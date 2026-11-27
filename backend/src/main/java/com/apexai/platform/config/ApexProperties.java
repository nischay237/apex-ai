package com.apexai.platform.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "apex")
public record ApexProperties(
    String aiEngineUrl,
    String internalServiceSecret,
    JwtProperties jwt,
    EncryptionProperties encryption,
    KafkaProperties kafka,
    RateLimitProperties rateLimit,
    CorsProperties cors
) {
    public record JwtProperties(
        String issuer,
        String signingSecret,
        long accessTtlSeconds,
        long refreshTtlSeconds
    ) {}

    public record EncryptionProperties(String key) {}

    public record KafkaProperties(boolean enabled) {}

    public record RateLimitProperties(int requestsPerMinute) {}

    public record CorsProperties(String allowedOrigins) {}
}
