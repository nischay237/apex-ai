package com.apexai.platform;

import com.apexai.platform.common.CryptoService;
import com.apexai.platform.common.HmacSigner;
import com.apexai.platform.common.OrgRole;
import com.apexai.platform.common.SecretRedactor;
import com.apexai.platform.config.ApexProperties;
import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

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
    void aesGcmRoundTripsCredentialsWithUniqueIvs() {
        CryptoService crypto = new CryptoService(props);
        String enc1 = crypto.encrypt("ghp_sensitive_repository_token_value");
        String enc2 = crypto.encrypt("ghp_sensitive_repository_token_value");

        assertThat(enc1).isNotEqualTo(enc2);
        assertThat(crypto.decrypt(enc1)).isEqualTo("ghp_sensitive_repository_token_value");
        assertThat(crypto.decrypt(enc2)).isEqualTo("ghp_sensitive_repository_token_value");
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
        assertThat(OrgRole.ENGINEER.atLeast(OrgRole.REVIEWER)).isFalse();
        assertThat(OrgRole.VIEWER.atLeast(OrgRole.ENGINEER)).isFalse();
    }
}
