package com.apexai.platform.web;

import com.apexai.platform.common.ApiResponse;
import com.apexai.platform.config.AiEngineClient;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/v1")
public class HealthController {

    private final AiEngineClient aiEngineClient;
    private final JdbcTemplate jdbcTemplate;

    public HealthController(AiEngineClient aiEngineClient, JdbcTemplate jdbcTemplate) {
        this.aiEngineClient = aiEngineClient;
        this.jdbcTemplate = jdbcTemplate;
    }

    @GetMapping("/health")
    public ApiResponse<Map<String, Object>> health() {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("service", "apex-control-plane");
        body.put("status", "UP");
        body.put("database", checkDatabase() ? "UP" : "DOWN");
        body.put("aiEngineReachable", aiEngineClient.isHealthy());
        body.put("resilience", aiEngineClient.resilienceSnapshot());
        body.put("timestamp", Instant.now().toString());
        return ApiResponse.ok(body);
    }

    @GetMapping("/health/ready")
    public ResponseEntity<ApiResponse<Map<String, Object>>> readiness() {
        boolean dbUp = checkDatabase();
        Map<String, Object> body = Map.of(
            "ready", dbUp,
            "database", dbUp ? "UP" : "DOWN",
            "aiEngineReachable", aiEngineClient.isHealthy(),
            "timestamp", Instant.now().toString()
        );
        return dbUp
            ? ResponseEntity.ok(ApiResponse.ok(body))
            : ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(ApiResponse.fail("NOT_READY", "Database unavailable"));
    }

    private boolean checkDatabase() {
        try {
            Integer one = jdbcTemplate.queryForObject("SELECT 1", Integer.class);
            return one != null && one == 1;
        } catch (Exception ex) {
            return false;
        }
    }
}
