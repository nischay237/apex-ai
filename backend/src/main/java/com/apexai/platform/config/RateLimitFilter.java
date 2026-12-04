package com.apexai.platform.config;

import com.apexai.platform.common.ApiResponse;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Distributed Redis-backed fixed-window rate limiter with stricter quotas on sensitive
 * authentication endpoints and automatic local-memory fallback when Redis is unavailable.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 5)
public class RateLimitFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger(RateLimitFilter.class);
    private static final int MAX_LOCAL_BUCKETS = 4096;

    private final int generalLimit;
    private final int authLimit;
    private final ObjectProvider<StringRedisTemplate> redisProvider;
    private final ObjectMapper objectMapper;
    private final ConcurrentHashMap<String, WindowCounter> windows = new ConcurrentHashMap<>();

    public RateLimitFilter(ApexProperties properties, ObjectProvider<StringRedisTemplate> redisProvider) {
        this(properties, redisProvider, new ObjectMapper());
    }

    @Autowired
    public RateLimitFilter(
        ApexProperties properties,
        ObjectProvider<StringRedisTemplate> redisProvider,
        ObjectMapper objectMapper
    ) {
        this.generalLimit = Math.max(30, properties.rateLimit().requestsPerMinute());
        this.authLimit = Math.max(5, properties.rateLimit().authRequestsPerMinute());
        this.redisProvider = redisProvider;
        this.objectMapper = objectMapper;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
        throws ServletException, IOException {

        String path = request.getRequestURI();
        if (path.startsWith("/actuator/") || path.startsWith("/api/v1/internal/") || path.startsWith("/api/v1/health")) {
            filterChain.doFilter(request, response);
            return;
        }

        boolean isSensitiveAuth = path.equals("/api/v1/auth/login") || path.equals("/api/v1/auth/register");
        int limit = isSensitiveAuth ? authLimit : generalLimit;
        String clientIp = extractClientKey(request);
        String tier = isSensitiveAuth ? "auth" : "api";
        String bucketKey = tier + ":" + clientIp;
        long currentMinute = Instant.now().getEpochSecond() / 60;

        CountResult result = incrementCounter(bucketKey, currentMinute);
        long count = result.count();

        response.setHeader("X-RateLimit-Limit", String.valueOf(limit));
        response.setHeader("X-RateLimit-Remaining", String.valueOf(Math.max(0, limit - count)));
        response.setHeader("X-RateLimit-Backend", result.backend());

        if (count > limit) {
            response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
            response.setHeader("Retry-After", "60");
            response.setContentType("application/json;charset=UTF-8");
            byte[] body = objectMapper
                .writeValueAsString(ApiResponse.fail("RATE_LIMIT_EXCEEDED", "Too many requests. Retry later."))
                .getBytes(StandardCharsets.UTF_8);
            response.getOutputStream().write(body);
            return;
        }

        filterChain.doFilter(request, response);
    }

    private CountResult incrementCounter(String bucketKey, long currentMinute) {
        StringRedisTemplate redis = redisProvider != null ? redisProvider.getIfAvailable() : null;
        if (redis != null) {
            String redisKey = "apex:v1:ratelimit:" + bucketKey + ":" + currentMinute;
            try {
                Long val = redis.opsForValue().increment(redisKey);
                if (val != null) {
                    if (val == 1L) {
                        redis.expire(redisKey, Duration.ofSeconds(120));
                    }
                    return new CountResult(val, "redis");
                }
            } catch (Exception ex) {
                log.debug("Redis rate-limit unavailable, falling back to local window: {}", ex.getMessage());
            }
        }

        if (windows.size() > MAX_LOCAL_BUCKETS) {
            windows.entrySet().removeIf(e -> e.getValue().minuteBucket() < currentMinute);
        }
        WindowCounter counter = windows.compute(bucketKey, (k, existing) -> {
            if (existing == null || existing.minuteBucket != currentMinute) {
                return new WindowCounter(currentMinute, new AtomicInteger(1));
            }
            existing.count.incrementAndGet();
            return existing;
        });
        return new CountResult(counter.count.get(), "local");
    }

    private String extractClientKey(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            String first = forwarded.split(",")[0].trim();
            if (first.matches("[A-Za-z0-9.:\\-]{3,64}")) {
                return first;
            }
        }
        return request.getRemoteAddr() != null ? request.getRemoteAddr() : "unknown";
    }

    public void resetWindows() {
        windows.clear();
    }

    private record WindowCounter(long minuteBucket, AtomicInteger count) {}

    private record CountResult(long count, String backend) {}
}
