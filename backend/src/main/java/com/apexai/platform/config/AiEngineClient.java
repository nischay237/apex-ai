package com.apexai.platform.config;

import com.apexai.platform.common.ApiResponse;
import com.apexai.platform.common.HmacSigner;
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
import java.util.Map;

/**
 * Authenticated HTTP client with configurable timeouts and correlation-ID propagation
 * for Control Plane <-> AI Execution Plane internal communication.
 */
@Component
public class AiEngineClient {

    private static final Logger log = LoggerFactory.getLogger(AiEngineClient.class);

    private final RestClient restClient;
    private final String baseUrl;
    private final HmacSigner hmacSigner;
    private final ObjectMapper objectMapper;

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
            log.warn("AI Engine call to {} failed: {}", path, ex.getMessage());
            return false;
        }
    }

    public String postSignedForString(String path, Map<String, Object> payload) {
        if (baseUrl.isEmpty()) {
            return "{\"citations\":[]}";
        }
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
}
