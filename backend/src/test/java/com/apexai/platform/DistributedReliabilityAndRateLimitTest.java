package com.apexai.platform;

import com.apexai.platform.config.ApexProperties;
import com.apexai.platform.config.RateLimitFilter;
import io.micrometer.core.instrument.MeterRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.ActiveProfiles;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

@SpringBootTest
@ActiveProfiles("test")
class DistributedReliabilityAndRateLimitTest {

    @Autowired
    private MeterRegistry meterRegistry;

    private ApexProperties testProps(int rpm, int authRpm) {
        return new ApexProperties(
            "test",
            "http://localhost:8000",
            "test-secret-32-bytes-minimum-12345",
            new ApexProperties.TimeoutProperties(2000, 5000),
            new ApexProperties.JwtProperties("https://apex.test", "jwt-secret-32-bytes-minimum-12345", 900, 604800),
            new ApexProperties.EncryptionProperties("enc-key-32-bytes-minimum-1234567", "v1", ""),
            new ApexProperties.KafkaProperties(false),
            new ApexProperties.RateLimitProperties(rpm, authRpm),
            new ApexProperties.CorsProperties("http://localhost:5173")
        );
    }

    @Test
    @SuppressWarnings("unchecked")
    void rateLimitFilterUsesRedisWhenAvailableAndEnforces429Quota() throws Exception {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        ValueOperations<String, String> ops = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(ops);
        when(ops.increment(anyString())).thenReturn(1L, 6L);

        ObjectProvider<StringRedisTemplate> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(redis);

        RateLimitFilter filter = new RateLimitFilter(testProps(30, 5), provider);

        // Request 1 allowed via Redis
        MockHttpServletRequest req1 = new MockHttpServletRequest("POST", "/api/v1/auth/login");
        req1.setRemoteAddr("10.0.0.15");
        MockHttpServletResponse res1 = new MockHttpServletResponse();
        filter.doFilter(req1, res1, new MockFilterChain());
        assertThat(res1.getStatus()).isEqualTo(200);
        assertThat(res1.getHeader("X-RateLimit-Backend")).isEqualTo("redis");
        assertThat(res1.getHeader("X-RateLimit-Limit")).isEqualTo("5");
        verify(redis).expire(anyString(), eq(Duration.ofSeconds(120)));

        // Request 6 exceeds auth limit (5) -> 429 Too Many Requests
        MockHttpServletRequest req2 = new MockHttpServletRequest("POST", "/api/v1/auth/login");
        req2.setRemoteAddr("10.0.0.15");
        MockHttpServletResponse res2 = new MockHttpServletResponse();
        filter.doFilter(req2, res2, new MockFilterChain());
        assertThat(res2.getStatus()).isEqualTo(429);
        assertThat(res2.getHeader("Retry-After")).isEqualTo("60");
        assertThat(res2.getContentAsString()).contains("RATE_LIMIT_EXCEEDED");
    }

    @Test
    @SuppressWarnings("unchecked")
    void rateLimitFilterFallsBackGracefullyWhenRedisThrows() throws Exception {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        when(redis.opsForValue()).thenThrow(new RuntimeException("Redis connection refused"));

        ObjectProvider<StringRedisTemplate> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(redis);

        RateLimitFilter filter = new RateLimitFilter(testProps(30, 5), provider);

        MockHttpServletRequest req = new MockHttpServletRequest("GET", "/api/v1/projects");
        req.setRemoteAddr("10.0.0.22");
        MockHttpServletResponse res = new MockHttpServletResponse();
        filter.doFilter(req, res, new MockFilterChain());

        assertThat(res.getStatus()).isEqualTo(200);
        assertThat(res.getHeader("X-RateLimit-Backend")).isEqualTo("local");
    }

    @Test
    void outboxAndDlqMicrometerMetricsAreRegistered() {
        assertThat(meterRegistry.find("apex.outbox.pending.backlog").gauge()).isNotNull();
        assertThat(meterRegistry.find("apex.outbox.dlq.backlog").gauge()).isNotNull();
        assertThat(meterRegistry.find("apex.outbox.published.total").counter()).isNotNull();
        assertThat(meterRegistry.find("apex.outbox.dead_lettered.total").counter()).isNotNull();
    }
}
