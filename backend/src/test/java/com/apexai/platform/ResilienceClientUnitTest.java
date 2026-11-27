package com.apexai.platform;

import com.apexai.platform.common.HmacSigner;
import com.apexai.platform.config.AiEngineClient;
import com.apexai.platform.config.ApexProperties;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class ResilienceClientUnitTest {

    @Test
    void circuitBreakerOpensAfterRepeatedAiEngineFailuresAndShortCircuits() {
        // Point to unreachable closed local port with ultra-short timeout to trigger deterministic failures
        ApexProperties props = new ApexProperties(
            "test",
            "http://127.0.0.1:19999",
            "resilience-test-hmac-secret-32-bytes-min",
            new ApexProperties.TimeoutProperties(200, 200),
            new ApexProperties.JwtProperties("https://apex.test", "jwt-secret-32-bytes-minimum-test", 900, 3600),
            new ApexProperties.EncryptionProperties("aes-256-gcm-unit-test-secret-key", "v1", ""),
            new ApexProperties.KafkaProperties(false),
            new ApexProperties.RateLimitProperties(120, 20),
            new ApexProperties.CorsProperties("http://localhost:5173")
        );
        AiEngineClient client = new AiEngineClient(props, new HmacSigner(props), new ObjectMapper());
        assertThat(client.getCircuitBreakerState()).isEqualTo(CircuitBreaker.State.CLOSED);

        // 4 consecutive failures exceed minimumNumberOfCalls=4 with 100% > 50% threshold
        for (int i = 0; i < 4; i++) {
            boolean ok = client.postSigned("/api/v1/workflows/execute", Map.of("execution_id", "exec-" + i));
            assertThat(ok).isFalse();
        }

        assertThat(client.getCircuitBreakerState()).isEqualTo(CircuitBreaker.State.OPEN);
        Map<String, Object> snap = client.resilienceSnapshot();
        assertThat(snap.get("circuitBreakerState")).isEqualTo("OPEN");
        assertThat((Integer) snap.get("bulkheadMaxConcurrentCalls")).isEqualTo(16);
    }
}
