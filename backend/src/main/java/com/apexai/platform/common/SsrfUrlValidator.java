package com.apexai.platform.common;

import org.springframework.stereotype.Component;

import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.util.Locale;
import java.util.Set;

/**
 * SSRF protection validator for externally supplied repository and webhook URLs.
 * Blocks non-HTTPS schemes, embedded credentials, loopback, RFC-1918 private networks,
 * link-local / cloud metadata endpoints (169.254.169.254, metadata.google.internal), and IPv6 ULA/link-local ranges.
 */
@Component
public class SsrfUrlValidator {

    private static final Set<String> BLOCKED_HOSTNAMES = Set.of(
        "localhost",
        "localhost.localdomain",
        "metadata.google.internal",
        "metadata.goog",
        "instance-data",
        "host.docker.internal",
        "kubernetes.default.svc"
    );

    public void validateRepositoryCloneUrl(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            throw new ApiExceptions.BadRequestException("Repository clone URL is required");
        }
        URI uri;
        try {
            uri = URI.create(rawUrl.trim());
        } catch (IllegalArgumentException ex) {
            throw new ApiExceptions.BadRequestException("Malformed repository URL");
        }

        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!"https".equals(scheme)) {
            throw new ApiExceptions.BadRequestException("Only HTTPS repository URLs are permitted (rejected scheme: " + scheme + ")");
        }
        if (uri.getRawUserInfo() != null && !uri.getRawUserInfo().isBlank()) {
            throw new ApiExceptions.BadRequestException("Embedded credentials in repository URL are forbidden; pass accessToken separately");
        }

        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new ApiExceptions.BadRequestException("Repository URL must specify a valid hostname");
        }
        String normalizedHost = host.toLowerCase(Locale.ROOT);
        if (BLOCKED_HOSTNAMES.contains(normalizedHost)
            || normalizedHost.endsWith(".local")
            || normalizedHost.endsWith(".internal")
            || normalizedHost.endsWith(".localhost")) {
            throw new ApiExceptions.BadRequestException("Repository URL targets a blocked internal/metadata host: " + host);
        }

        // Reject literal IP addresses pointing to private, loopback, link-local, or cloud metadata subnets
        if (isIpLiteral(normalizedHost)) {
            try {
                InetAddress addr = InetAddress.getByName(normalizedHost);
                if (isDisallowedAddress(addr)) {
                    throw new ApiExceptions.BadRequestException("Repository URL targets a disallowed private/loopback/metadata IP: " + host);
                }
            } catch (UnknownHostException ex) {
                throw new ApiExceptions.BadRequestException("Invalid IP literal in repository URL");
            }
        }
    }

    private boolean isIpLiteral(String host) {
        String stripped = host.startsWith("[") && host.endsWith("]") ? host.substring(1, host.length() - 1) : host;
        return stripped.matches("^[0-9.]+$") || stripped.contains(":");
    }

    static boolean isDisallowedAddress(InetAddress addr) {
        if (addr.isAnyLocalAddress()
            || addr.isLoopbackAddress()
            || addr.isLinkLocalAddress()
            || addr.isSiteLocalAddress()
            || addr.isMulticastAddress()) {
            return true;
        }
        byte[] bytes = addr.getAddress();
        if (bytes.length == 4) {
            int b0 = bytes[0] & 0xFF;
            int b1 = bytes[1] & 0xFF;
            // 100.64.0.0/10 CGNAT, 169.254.0.0/16 cloud metadata, 0.0.0.0/8
            if (b0 == 0 || (b0 == 100 && b1 >= 64 && b1 <= 127) || (b0 == 169 && b1 == 254)) {
                return true;
            }
        } else if (bytes.length == 16) {
            // fc00::/7 Unique Local Address (ULA)
            int b0 = bytes[0] & 0xFF;
            if ((b0 & 0xFE) == 0xFC) {
                return true;
            }
        }
        return false;
    }
}
