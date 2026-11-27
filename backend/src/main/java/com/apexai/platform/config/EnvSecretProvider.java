package com.apexai.platform.config;

import org.springframework.stereotype.Component;

import java.util.Optional;

/**
 * Default zero-dependency SecretProvider backed by injected OS environment variables
 * (populated via Kubernetes External Secrets Operator, Vault Agent Injector, or local .env).
 */
@Component
public class EnvSecretProvider implements SecretProvider {

    @Override
    public String providerName() {
        return "environment";
    }

    @Override
    public Optional<String> getSecret(String key) {
        String value = System.getenv(key);
        if (value == null || value.isBlank()) {
            return Optional.empty();
        }
        return Optional.of(value);
    }
}
