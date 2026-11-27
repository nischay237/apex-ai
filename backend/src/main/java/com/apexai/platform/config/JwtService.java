package com.apexai.platform.config;

import com.apexai.platform.common.ApiExceptions;
import com.apexai.platform.common.OrgRole;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import org.slf4j.MDC;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.UUID;

@Service
public class JwtService {

    private final ApexProperties properties;
    private final JwtEncoder jwtEncoder;
    private final JwtDecoder jwtDecoder;

    public JwtService(ApexProperties properties) {
        this.properties = properties;
        SecretKey key = deriveKey(properties.jwt().signingSecret());
        this.jwtEncoder = new NimbusJwtEncoder(new ImmutableSecret<>(key));
        this.jwtDecoder = NimbusJwtDecoder.withSecretKey(key)
            .macAlgorithm(MacAlgorithm.HS256)
            .build();
    }

    private SecretKey deriveKey(String rawSecret) {
        try {
            byte[] keyBytes = MessageDigest.getInstance("SHA-256")
                .digest(rawSecret.getBytes(StandardCharsets.UTF_8));
            return new SecretKeySpec(keyBytes, "HmacSHA256");
        } catch (Exception e) {
            throw new IllegalStateException("Failed to derive JWT HMAC key", e);
        }
    }

    public JwtDecoder getDecoder() {
        return jwtDecoder;
    }

    public String issueAccessToken(CurrentUser user) {
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
            .issuer(properties.jwt().issuer())
            .issuedAt(now)
            .expiresAt(now.plusSeconds(properties.jwt().accessTtlSeconds()))
            .subject(user.userId().toString())
            .claim("email", user.email())
            .claim("fullName", user.fullName())
            .claim("orgId", user.organizationId().toString())
            .claim("role", user.role().name())
            .build();
        JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
        return jwtEncoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
    }

    public CurrentUser extractCurrentUser(Authentication authentication) {
        if (authentication == null || !(authentication.getPrincipal() instanceof Jwt jwt)) {
            throw new ApiExceptions.UnauthorizedException("Missing or invalid JWT authentication");
        }
        String orgId = jwt.getClaimAsString("orgId");
        UUID orgUuid = UUID.fromString(orgId);
        MDC.put("orgId", orgId);
        TenantContext.setOrganizationId(orgUuid);
        return new CurrentUser(
            UUID.fromString(jwt.getSubject()),
            jwt.getClaimAsString("email"),
            jwt.getClaimAsString("fullName"),
            orgUuid,
            OrgRole.valueOf(jwt.getClaimAsString("role"))
        );
    }

    public void requireRole(CurrentUser user, OrgRole minimumRole) {
        if (!user.role().atLeast(minimumRole)) {
            throw new ApiExceptions.ForbiddenException(
                "Action requires role " + minimumRole + " or higher (current: " + user.role() + ")"
            );
        }
    }
}
