package com.apexai.platform.config;

import com.apexai.platform.common.ApiResponse;
import com.apexai.platform.common.HmacSigner;
import io.github.resilience4j.bulkhead.Bulkhead;
import io.github.resilience4j.bulkhead.BulkheadConfig;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerConfig;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.ObjectMapper;

import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

/**
 * Resilience4j-protected (CircuitBreaker + Bulkhead) authenticated HTTP client
 * with configurable timeouts and correlation-ID propagation for Control Plane <-> AI Engine traffic.
 */
@Component
public class AiEngineClient {

    private static final Logger log = LoggerFactory.getLogger(AiEngineClient.class);

    private final RestClient restClient;
    private final String baseUrl;
    private final HmacSigner hmacSigner;
    private final ObjectMapper objectMapper;
    private final CircuitBreaker circuitBreaker;
    private final Bulkhead bulkhead;

    public AiEngineClient(ApexProperties properties, HmacSigner hmacSigner, ObjectMapper objectMapper) {
        this.baseUrl = properties.aiEngineUrl() == null ? "" : properties.aiEngineUrl().trim();
        ApexProperties.TimeoutProperties timeouts = properties.timeouts() != null
            ? properties.timeouts()
            : new ApexProperties.TimeoutProperties(2000, 5000);
        SimpleClientHttpRequestFactory rf = new SimpleClientHttpRequestFactory();
        rf.setConnectTimeout(Duration.ofMillis(timeouts.connectTimeoutMs()));
        rf.setReadTimeout(Duration.ofMillis(timeouts.readTimeoutMs()));
        this.restClient = RestClient.builder()
            .baseUrl(this.baseUrl.isEmpty() ? "http://localhost:8000" : this.baseUrl)
            .requestFactory(rf)
            .build();
        this.hmacSigner = hmacSigner;
        this.objectMapper = objectMapper;

        CircuitBreakerConfig cbConfig = CircuitBreakerConfig.custom()
            .slidingWindowSize(8)
            .minimumNumberOfCalls(4)
            .failureRateThreshold(50.0f)
            .waitDurationInOpenState(Duration.ofSeconds(20))
            .permittedNumberOfCallsInHalfOpenState(2)
            .build();
        this.circuitBreaker = CircuitBreaker.of("ai-engine-client", cbConfig);

        BulkheadConfig bhConfig = BulkheadConfig.custom()
            .maxConcurrentCalls(16)
            .maxWaitDuration(Duration.ofMillis(500))
            .build();
        this.bulkhead = Bulkhead.of("ai-engine-bulkhead", bhConfig);
    }

    @Async
    public void postSignedAsync(String path, Map<String, Object> payload, Runnable onComplete) {
        if (!baseUrl.isEmpty()) {
            postSigned(path, payload);
        }
        if (onComplete != null) {
            onComplete.run();
        }
    }

    public boolean postSigned(String path, Map<String, Object> payload) {
        if (baseUrl.isEmpty()) {
            return false;
        }
        try {
            return circuitBreaker.executeSupplier(() ->
                bulkhead.executeSupplier(() -> {
                    try {
                        String body = objectMapper.writeValueAsString(payload);
                        String timestamp = String.valueOf(Instant.now().getEpochSecond());
                        String signature = hmacSigner.sign(timestamp, body);

                        restClient.post()
                            .uri(path)
                            .contentType(MediaType.APPLICATION_JSON)
                            .header("X-Apex-Timestamp", timestamp)
                            .header("X-Apex-Signature", signature)
                            .header(CorrelationIdFilter.TRACE_HEADER, ApiResponse.currentTraceId())
                            .body(body)
                            .retrieve()
                            .toBodilessEntity();
                        return true;
                    } catch (Exception ex) {
                        throw new IllegalStateException("AI Engine POST failed: " + ex.getMessage(), ex);
                    }
                })
            );
        } catch (Exception ex) {
            log.warn("AI Engine call to {} failed (cbState={}): {}", path, circuitBreaker.getState(), ex.getMessage());
            return false;
        }
    }

    public String postSignedForString(String path, Map<String, Object> payload) {
        if (baseUrl.isEmpty()) {
            return "{\"citations\":[]}";
        }
        return circuitBreaker.executeSupplier(() ->
            bulkhead.executeSupplier(() -> {
                String body = objectMapper.writeValueAsString(payload);
                String timestamp = String.valueOf(Instant.now().getEpochSecond());
                String signature = hmacSigner.sign(timestamp, body);

                return restClient.post()
                    .uri(path)
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("X-Apex-Timestamp", timestamp)
                    .header("X-Apex-Signature", signature)
                    .header(CorrelationIdFilter.TRACE_HEADER, ApiResponse.currentTraceId())
                    .body(body)
                    .retrieve()
                    .body(String.class);
            })
        );
    }

    @SuppressWarnings("unchecked")
    public Optional<Map<String, Object>> postSignedForMap(String path, Map<String, Object> payload) {
        if (baseUrl.isEmpty()) {
            return Optional.empty();
        }
        try {
            String raw = postSignedForString(path, payload);
            if (raw == null || raw.isBlank()) {
                return Optional.empty();
            }
            return Optional.of(new LinkedHashMap<>(objectMapper.readValue(raw, Map.class)));
        } catch (Exception ex) {
            log.warn("AI Engine map call to {} failed (cbState={}): {}", path, circuitBreaker.getState(), ex.getMessage());
            return Optional.empty();
        }
    }

    public boolean isHealthy() {
        if (baseUrl.isEmpty()) {
            return false;
        }
        try {
            String response = restClient.get().uri("/health").retrieve().body(String.class);
            return response != null && response.contains("ok");
        } catch (Exception ex) {
            return false;
        }
    }

    public Map<String, Object> resilienceSnapshot() {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("circuitBreakerState", circuitBreaker.getState().name());
        map.put("failureRatePct", circuitBreaker.getMetrics().getFailureRate());
        map.put("bufferedCalls", circuitBreaker.getMetrics().getNumberOfBufferedCalls());
        map.put("failedCalls", circuitBreaker.getMetrics().getNumberOfFailedCalls());
        map.put("bulkheadAvailableCalls", bulkhead.getMetrics().getAvailableConcurrentCalls());
        map.put("bulkheadMaxConcurrentCalls", bulkhead.getMetrics().getMaxAllowedConcurrentCalls());
        return map;
    }

    public CircuitBreaker.State getCircuitBreakerState() {
        return circuitBreaker.getState();
    }
}
