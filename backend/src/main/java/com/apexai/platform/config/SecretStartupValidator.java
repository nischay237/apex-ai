package com.apexai.platform.config;

import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Fail-fast secret validation at application bootstrap.
 * Rejects missing secrets in every environment and rejects short, placeholder, or duplicate
 * cryptographic secrets in staging/production environments.
 */
@Component
public class SecretStartupValidator {

    private static final Logger log = LoggerFactory.getLogger(SecretStartupValidator.class);

    private static final Set<String> RELAXED_ENVS = Set.of("local", "dev", "development", "test");
    private static final List<String> FORBIDDEN_PLACEHOLDERS = List.of(
        "change-me",
        "replace-with",
        "apex-dev-",
        "apex-local-dev-",
        "apex-test-",
        "default-secret",
        "password123",
        "0000000000000000"
    );

    private final ApexProperties properties;

    public SecretStartupValidator(ApexProperties properties) {
        this.properties = properties;
    }

    @PostConstruct
    public void validateOnStartup() {
        validate(properties);
    }

    public static void validate(ApexProperties props) {
        String env = props.env() == null ? "production" : props.env().trim().toLowerCase(Locale.ROOT);
        boolean strict = !RELAXED_ENVS.contains(env);

        List<String> violations = new ArrayList<>();
        String jwtSecret = props.jwt() != null ? props.jwt().signingSecret() : null;
        String hmacSecret = props.internalServiceSecret();
        String encKey = props.encryption() != null ? props.encryption().key() : null;

        checkSecret("APEX_JWT_SIGNING_SECRET", jwtSecret, strict, violations);
        checkSecret("APEX_INTERNAL_SERVICE_SECRET", hmacSecret, strict, violations);
        checkSecret("APEX_CREDENTIAL_ENCRYPTION_KEY", encKey, strict, violations);

        if (strict && jwtSecret != null && hmacSecret != null && encKey != null) {
            if (jwtSecret.equals(hmacSecret) || jwtSecret.equals(encKey) || hmacSecret.equals(encKey)) {
                violations.add("Cryptographic separation violation: JWT signing secret, HMAC service secret, and AES encryption key MUST be distinct in " + env);
            }
        }

        if (!violations.isEmpty()) {
            throw new IllegalStateException("APEX AI secret configuration validation failed (" + env + "): " + String.join("; ", violations));
        }

        log.info("Secret startup validation passed for environment={} (strict={}, encryptionKeyVersion={})",
            env, strict, props.encryption().keyVersion());
    }

    private static void checkSecret(String name, String value, boolean strict, List<String> violations) {
        if (value == null || value.isBlank()) {
            violations.add(name + " is missing or empty");
            return;
        }
        if (value.length() < 32) {
            violations.add(name + " must be at least 32 characters (found " + value.length() + ")");
        }
        if (strict) {
            String lower = value.toLowerCase(Locale.ROOT);
            for (String marker : FORBIDDEN_PLACEHOLDERS) {
                if (lower.contains(marker)) {
                    violations.add(name + " contains forbidden development placeholder marker '" + marker + "'");
                }
            }
        }
    }
}
