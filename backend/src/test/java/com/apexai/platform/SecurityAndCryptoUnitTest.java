package com.apexai.platform;

import com.apexai.platform.common.ApiExceptions;
import com.apexai.platform.common.CryptoService;
import com.apexai.platform.common.HmacSigner;
import com.apexai.platform.common.OrgRole;
import com.apexai.platform.common.SecretRedactor;
import com.apexai.platform.common.SsrfUrlValidator;
import com.apexai.platform.config.ApexProperties;
import com.apexai.platform.config.SecretStartupValidator;
import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SecurityAndCryptoUnitTest {

    private final ApexProperties props = new ApexProperties(
        "test",
        "http://localhost:8000",
        "unit-test-hmac-secret-32-bytes-minimum",
        new ApexProperties.TimeoutProperties(2000, 5000),
        new ApexProperties.JwtProperties("https://apex.test", "jwt-secret-32-bytes-minimum-test", 900, 3600),
        new ApexProperties.EncryptionProperties("aes-256-gcm-unit-test-secret-key", "v1", ""),
        new ApexProperties.KafkaProperties(false),
        new ApexProperties.RateLimitProperties(120, 20),
        new ApexProperties.CorsProperties("http://localhost:5173")
    );

    @Test
    void secretRedactorMasksApiKeysTokensAndDbPasswords() {
        SecretRedactor redactor = new SecretRedactor();
        String raw = "Authorization: sk-proj-AbCdEf12345678901234567890 github=ghp_1234567890abcdefghij123456 "
            + "db=postgresql://apex:superSecretPass@localhost:5432/apex_ai";

        String redacted = redactor.redact(raw);

        assertThat(redacted).doesNotContain("sk-proj-AbCdEf");
        assertThat(redacted).doesNotContain("ghp_1234567890");
        assertThat(redacted).doesNotContain("superSecretPass");
        assertThat(redacted).contains("[REDACTED_SECRET]");
        assertThat(redacted).contains("[REDACTED_PASSWORD]");
    }

    @Test
    void aesGcmRoundTripsCredentialsWithUniqueIvsAndKeyVersionRotation() {
        CryptoService cryptoV1 = new CryptoService(props);
        String enc1 = cryptoV1.encrypt("ghp_sensitive_repository_token_value");
        String enc2 = cryptoV1.encrypt("ghp_sensitive_repository_token_value");

        assertThat(enc1).startsWith("v1:");
        assertThat(enc1).isNotEqualTo(enc2);
        assertThat(cryptoV1.decrypt(enc1)).isEqualTo("ghp_sensitive_repository_token_value");
        assertThat(cryptoV1.needsReEncryption(enc1)).isFalse();

        // Rotate active encryption key to v2 while retaining v1 in previousKeys
        ApexProperties rotatedProps = new ApexProperties(
            "production",
            "http://localhost:8000",
            "prod-hmac-9a8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d",
            new ApexProperties.TimeoutProperties(2000, 5000),
            new ApexProperties.JwtProperties("https://apex.prod", "prod-jwt-1f2e3d4c5b6a79887766554433221100", 900, 3600),
            new ApexProperties.EncryptionProperties(
                "prod-aes-v2-key-99887766554433221100aabbccdd",
                "v2",
                "v1=aes-256-gcm-unit-test-secret-key"
            ),
            new ApexProperties.KafkaProperties(false),
            new ApexProperties.RateLimitProperties(120, 20),
            new ApexProperties.CorsProperties("https://apex.prod")
        );
        CryptoService cryptoV2 = new CryptoService(rotatedProps);

        // Old v1 ciphertext still decrypts and flags needsReEncryption=true
        assertThat(cryptoV2.decrypt(enc1)).isEqualTo("ghp_sensitive_repository_token_value");
        assertThat(cryptoV2.needsReEncryption(enc1)).isTrue();

        // Re-encrypting moves ciphertext to v2:
        String rotated = cryptoV2.reEncrypt(enc1);
        assertThat(rotated).startsWith("v2:");
        assertThat(cryptoV2.needsReEncryption(rotated)).isFalse();
        assertThat(cryptoV2.decrypt(rotated)).isEqualTo("ghp_sensitive_repository_token_value");
    }

    @Test
    void secretStartupValidatorFailsFastOnWeakPlaceholderOrDuplicateProductionSecrets() {
        // Missing secret fails even in local
        ApexProperties missing = new ApexProperties(
            "local", "http://localhost:8000", "",
            new ApexProperties.TimeoutProperties(2000, 5000),
            new ApexProperties.JwtProperties("https://apex.local", "a".repeat(32), 900, 3600),
            new ApexProperties.EncryptionProperties("b".repeat(32), "v1", ""),
            new ApexProperties.KafkaProperties(false),
            new ApexProperties.RateLimitProperties(120, 20),
            new ApexProperties.CorsProperties("http://localhost:5173")
        );
        assertThatThrownBy(() -> SecretStartupValidator.validate(missing))
            .isInstanceOf(IllegalStateException.class)
            .hasMessageContaining("APEX_INTERNAL_SERVICE_SECRET is missing");

        // Placeholder marker fails in production
        ApexProperties placeholder = new ApexProperties(
            "production", "http://localhost:8000", "apex-dev-internal-hmac-secret-change-me",
            new ApexProperties.TimeoutProperties(2000, 5000),
            new ApexProperties.JwtProperties("https://apex.prod", "prod-jwt-1f2e3d4c5b6a79887766554433221100", 900, 3600),
            new ApexProperties.EncryptionProperties("prod-aes-99887766554433221100aabbccddeeff", "v1", ""),
            new ApexProperties.KafkaProperties(false),
            new ApexProperties.RateLimitProperties(120, 20),
            new ApexProperties.CorsProperties("https://apex.prod")
        );
        assertThatThrownBy(() -> SecretStartupValidator.validate(placeholder))
            .isInstanceOf(IllegalStateException.class)
            .hasMessageContaining("forbidden development placeholder");

        // Identical secrets across JWT and HMAC fail cryptographic separation check in production
        String shared = "9f8e7d6c5b4a3928172635445362718099887766";
        ApexProperties reused = new ApexProperties(
            "production", "http://localhost:8000", shared,
            new ApexProperties.TimeoutProperties(2000, 5000),
            new ApexProperties.JwtProperties("https://apex.prod", shared, 900, 3600),
            new ApexProperties.EncryptionProperties("11223344556677889900aabbccddeeff00112233", "v1", ""),
            new ApexProperties.KafkaProperties(false),
            new ApexProperties.RateLimitProperties(120, 20),
            new ApexProperties.CorsProperties("https://apex.prod")
        );
        assertThatThrownBy(() -> SecretStartupValidator.validate(reused))
            .isInstanceOf(IllegalStateException.class)
            .hasMessageContaining("Cryptographic separation violation");

        // Distinct 32+ char high-entropy secrets pass in production
        ApexProperties validProd = new ApexProperties(
            "production", "http://localhost:8000", "hmac-9f8e7d6c5b4a39281726354453627180",
            new ApexProperties.TimeoutProperties(2000, 5000),
            new ApexProperties.JwtProperties("https://apex.prod", "jwt-11223344556677889900aabbccddeeff", 900, 3600),
            new ApexProperties.EncryptionProperties("aes-ffeeddccbbaa00998877665544332211", "v1", ""),
            new ApexProperties.KafkaProperties(false),
            new ApexProperties.RateLimitProperties(120, 20),
            new ApexProperties.CorsProperties("https://apex.prod")
        );
        SecretStartupValidator.validate(validProd);
    }

    @Test
    void ssrfUrlValidatorBlocksMetadataLoopbackPrivateAndNonHttpsUrls() {
        SsrfUrlValidator validator = new SsrfUrlValidator();
        // Legitimate HTTPS Git URL passes
        validator.validateRepositoryCloneUrl("https://github.com/nischay237/apex-ai.git");

        // Attack URLs MUST all be rejected
        for (String malicious : new String[]{
            "http://169.254.169.254/latest/meta-data/",
            "https://169.254.169.254/latest/meta-data/",
            "https://metadata.google.internal/computeMetadata/v1/",
            "https://127.0.0.1:8080/internal",
            "https://localhost/repo.git",
            "https://10.0.0.12/internal.git",
            "https://192.168.1.50/repo.git",
            "https://172.16.0.4/repo.git",
            "file:///etc/passwd",
            "https://user:secretpass@github.com/org/repo.git"
        }) {
            assertThatThrownBy(() -> validator.validateRepositoryCloneUrl(malicious))
                .as("Expected SSRF rejection for: " + malicious)
                .isInstanceOf(ApiExceptions.BadRequestException.class);
        }
    }

    @Test
    void hmacSignerVerifiesValidPayloadAndRejectsReplayOrTampering() {
        HmacSigner signer = new HmacSigner(props);
        String body = "{\"execution_id\":\"123\",\"event_type\":\"STAGE_UPDATE\"}";
        String now = String.valueOf(Instant.now().getEpochSecond());
        String sig = signer.sign(now, body);

        assertThat(signer.verify(now, sig, body)).isTrue();
        assertThat(signer.verify(now, sig, body + "tampered")).isFalse();

        String expired = String.valueOf(Instant.now().minusSeconds(600).getEpochSecond());
        assertThat(signer.verify(expired, signer.sign(expired, body), body)).isFalse();
    }

    @Test
    void rbacRoleHierarchyEnforcesLeastPrivilege() {
        assertThat(OrgRole.OWNER.atLeast(OrgRole.ADMIN)).isTrue();
        assertThat(OrgRole.ADMIN.atLeast(OrgRole.REVIEWER)).isTrue();
        assertThat(OrgRole.REVIEWER.atLeast(OrgRole.ADMIN)).isFalse();
        assertThat(OrgRole.DEVELOPER.atLeast(OrgRole.REVIEWER)).isFalse();
        assertThat(OrgRole.ENGINEER.atLeast(OrgRole.REVIEWER)).isFalse();
        assertThat(OrgRole.VIEWER.atLeast(OrgRole.DEVELOPER)).isFalse();
    }
}
