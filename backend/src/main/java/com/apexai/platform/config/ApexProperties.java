package com.apexai.platform.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "apex")
public record ApexProperties(
    String env,
    String aiEngineUrl,
    String internalServiceSecret,
    TimeoutProperties timeouts,
    JwtProperties jwt,
    EncryptionProperties encryption,
    KafkaProperties kafka,
    RateLimitProperties rateLimit,
    CorsProperties cors
) {
    public record TimeoutProperties(
        int connectTimeoutMs,
        int readTimeoutMs
    ) {
        public TimeoutProperties {
            if (connectTimeoutMs <= 0) connectTimeoutMs = 2000;
            if (readTimeoutMs <= 0) readTimeoutMs = 5000;
        }
    }

    public record JwtProperties(
        String issuer,
        String signingSecret,
        long accessTtlSeconds,
        long refreshTtlSeconds
    ) {}

    public record EncryptionProperties(
        String key,
        String keyVersion,
        String previousKeys
    ) {
        public EncryptionProperties {
            if (keyVersion == null || keyVersion.isBlank()) keyVersion = "v1";
            if (previousKeys == null) previousKeys = "";
        }
    }

    public record KafkaProperties(boolean enabled) {}

    public record RateLimitProperties(
        int requestsPerMinute,
        int authRequestsPerMinute
    ) {
        public RateLimitProperties {
            if (requestsPerMinute <= 0) requestsPerMinute = 180;
            if (authRequestsPerMinute <= 0) authRequestsPerMinute = 20;
        }
    }

    public record CorsProperties(String allowedOrigins) {}
}
