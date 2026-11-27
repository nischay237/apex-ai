package com.apexai.platform.common;

import com.apexai.platform.config.ApexProperties;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;

/**
 * HMAC-SHA256 request signer and verifier with a 300-second replay window
 * for authenticating internal Control Plane <-> AI Execution Plane calls.
 */
@Component
public class HmacSigner {

    private static final long REPLAY_WINDOW_SECONDS = 300;
    private final byte[] secretBytes;

    public HmacSigner(ApexProperties properties) {
        this.secretBytes = properties.internalServiceSecret().getBytes(StandardCharsets.UTF_8);
    }

    public String sign(String timestamp, String body) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secretBytes, "HmacSHA256"));
            String canonical = timestamp + "." + (body == null ? "" : body);
            return HexFormat.of().formatHex(mac.doFinal(canonical.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("HMAC signing failed", e);
        }
    }

    public boolean verify(String timestamp, String signature, String body) {
        if (timestamp == null || signature == null || timestamp.isBlank() || signature.isBlank()) {
            return false;
        }
        try {
            long ts = Long.parseLong(timestamp);
            long now = Instant.now().getEpochSecond();
            if (Math.abs(now - ts) > REPLAY_WINDOW_SECONDS) {
                return false;
            }
            String expected = sign(timestamp, body);
            return MessageDigest.isEqual(
                expected.getBytes(StandardCharsets.UTF_8),
                signature.getBytes(StandardCharsets.UTF_8)
            );
        } catch (NumberFormatException e) {
            return false;
        }
    }
}
