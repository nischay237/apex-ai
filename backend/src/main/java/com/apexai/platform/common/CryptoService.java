package com.apexai.platform.common;

import com.apexai.platform.config.ApexProperties;
import org.springframework.stereotype.Component;

import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Versioned AES-256-GCM authenticated encryption for stored repository and provider credentials.
 * Supports zero-downtime key rotation via `keyVersion` + comma-separated `previousKeys` ("v1=...,v0=...").
 */
@Component
public class CryptoService {

    private static final int GCM_IV_LENGTH = 12;
    private static final int GCM_TAG_BITS = 128;

    private final String activeKeyVersion;
    private final SecretKey activeKey;
    private final Map<String, SecretKey> keyring;
    private final SecureRandom secureRandom = new SecureRandom();

    public CryptoService(ApexProperties properties) {
        this.activeKeyVersion = (properties.encryption().keyVersion() == null || properties.encryption().keyVersion().isBlank())
            ? "v1"
            : properties.encryption().keyVersion().trim();
        Map<String, SecretKey> keys = new LinkedHashMap<>();
        this.activeKey = deriveAesKey(properties.encryption().key());
        keys.put(this.activeKeyVersion, this.activeKey);

        String previous = properties.encryption().previousKeys();
        if (previous != null && !previous.isBlank()) {
            for (String entry : previous.split(",")) {
                String trimmed = entry.trim();
                if (trimmed.isEmpty()) continue;
                int sep = trimmed.indexOf('=');
                if (sep > 0 && sep < trimmed.length() - 1) {
                    String ver = trimmed.substring(0, sep).trim();
                    String rawKey = trimmed.substring(sep + 1).trim();
                    if (!ver.isEmpty() && !rawKey.isEmpty() && !keys.containsKey(ver)) {
                        keys.put(ver, deriveAesKey(rawKey));
                    }
                }
            }
        }
        this.keyring = Collections.unmodifiableMap(keys);
    }

    private SecretKey deriveAesKey(String rawSecret) {
        if (rawSecret == null || rawSecret.isBlank()) {
            throw new IllegalStateException("AES-256-GCM encryption key must be configured");
        }
        try {
            byte[] keyBytes = MessageDigest.getInstance("SHA-256")
                .digest(rawSecret.getBytes(StandardCharsets.UTF_8));
            return new SecretKeySpec(keyBytes, "AES");
        } catch (Exception e) {
            throw new IllegalStateException("Failed to initialize AES-256-GCM key", e);
        }
    }

    public String getActiveKeyVersion() {
        return activeKeyVersion;
    }

    public String encrypt(String plaintext) {
        if (plaintext == null || plaintext.isBlank()) {
            return null;
        }
        try {
            byte[] iv = new byte[GCM_IV_LENGTH];
            secureRandom.nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, activeKey, new GCMParameterSpec(GCM_TAG_BITS, iv));
            byte[] ciphertext = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
            ByteBuffer buffer = ByteBuffer.allocate(iv.length + ciphertext.length);
            buffer.put(iv);
            buffer.put(ciphertext);
            return activeKeyVersion + ":" + Base64.getEncoder().encodeToString(buffer.array());
        } catch (Exception e) {
            throw new IllegalStateException("Encryption failed", e);
        }
    }

    public String decrypt(String encoded) {
        if (encoded == null || encoded.isBlank()) {
            return null;
        }
        int sep = encoded.indexOf(':');
        if (sep > 0 && sep < 16) {
            String version = encoded.substring(0, sep);
            String payload = encoded.substring(sep + 1);
            SecretKey key = keyring.get(version);
            if (key == null) {
                throw new IllegalStateException("No decryption key configured for version: " + version);
            }
            return decryptWithKey(payload, key);
        }
        // Legacy unversioned ciphertext fallback: attempt active key then previous keys
        for (SecretKey candidate : keyring.values()) {
            try {
                return decryptWithKey(encoded, candidate);
            } catch (IllegalStateException ignored) {
                // try next configured key
            }
        }
        throw new IllegalStateException("Decryption failed across all configured key versions");
    }

    public boolean needsReEncryption(String encoded) {
        if (encoded == null || encoded.isBlank()) {
            return false;
        }
        return !encoded.startsWith(activeKeyVersion + ":");
    }

    public String reEncrypt(String encoded) {
        if (encoded == null || encoded.isBlank()) {
            return null;
        }
        return encrypt(decrypt(encoded));
    }

    private String decryptWithKey(String base64Payload, SecretKey key) {
        try {
            byte[] decoded = Base64.getDecoder().decode(base64Payload);
            ByteBuffer buffer = ByteBuffer.wrap(decoded);
            byte[] iv = new byte[GCM_IV_LENGTH];
            buffer.get(iv);
            byte[] ciphertext = new byte[buffer.remaining()];
            buffer.get(ciphertext);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, iv));
            return new String(cipher.doFinal(ciphertext), StandardCharsets.UTF_8);
        } catch (Exception e) {
            throw new IllegalStateException("Decryption failed", e);
        }
    }

    public String sha256Hex(String value) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(hash.length * 2);
            for (byte b : hash) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            throw new IllegalStateException("SHA-256 hashing failed", e);
        }
    }
}
