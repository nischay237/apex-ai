package com.apexai.platform.web;

import com.apexai.platform.config.AiEngineClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.Map;

@RestController
@RequestMapping("/api/v1")
public class HealthController {

    private final AiEngineClient aiEngineClient;

    public HealthController(AiEngineClient aiEngineClient) {
        this.aiEngineClient = aiEngineClient;
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        return Map.of(
            "service", "apex-control-plane",
            "status", "UP",
            "aiEngineReachable", aiEngineClient.isHealthy(),
            "timestamp", Instant.now().toString()
        );
    }
}
