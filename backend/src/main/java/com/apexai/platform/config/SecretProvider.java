package com.apexai.platform.config;

import java.util.Optional;

/**
 * Abstraction for resolving external secrets from environment variables or an external
 * KMS/Vault backend (HashiCorp Vault KV-v2, AWS Secrets Manager, GCP Secret Manager).
 */
public interface SecretProvider {
    String providerName();
    Optional<String> getSecret(String key);
}
