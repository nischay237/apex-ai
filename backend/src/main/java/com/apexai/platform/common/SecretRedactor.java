package com.apexai.platform.common;

import org.springframework.stereotype.Component;

import java.util.List;
import java.util.regex.Pattern;

/**
 * Deterministic pre-persistence and pre-telemetry secret redactor.
 * Masks API keys, GitHub PATs, AWS keys, Bearer JWTs, and database connection credentials.
 */
@Component
public class SecretRedactor {

    private static final List<Pattern> SECRET_PATTERNS = List.of(
        Pattern.compile("sk-(?:proj-|live-|test-)?[A-Za-z0-9_\\-]{20,}"),
        Pattern.compile("gh[pousr]_[A-Za-z0-9]{20,}"),
        Pattern.compile("github_pat_[A-Za-z0-9_]{20,}"),
        Pattern.compile("AKIA[0-9A-Z]{16}"),
        Pattern.compile("AIza[0-9A-Za-z\\-_]{35}"),
        Pattern.compile("eyJ[A-Za-z0-9_\\-]{10,}\\.[A-Za-z0-9_\\-]{10,}\\.[A-Za-z0-9_\\-]{10,}"),
        Pattern.compile("(?i)(password|passwd|secret|api_key|apikey|token)(\\s*[:=]\\s*['\"]?)([^'\"\\s,}]{6,})"),
        Pattern.compile("(postgres(?:ql)?|mysql|redis|amqp)://[^:\\s]+:([^@\\s]+)@")
    );

    public String redact(String input) {
        if (input == null || input.isBlank()) {
            return input;
        }
        String result = input;
        for (int i = 0; i < SECRET_PATTERNS.size(); i++) {
            Pattern p = SECRET_PATTERNS.get(i);
            if (i == 6) {
                result = p.matcher(result).replaceAll("$1$2[REDACTED_SECRET]");
            } else if (i == 7) {
                // Redaction mask string (not a credential)
                result = p.matcher(result).replaceAll("$1://[REDACTED_USER]:[REDACTED_PASSWORD]@"); // nosemgrep: generic.secrets.security.detected-username-and-password-in-uri.detected-username-and-password-in-uri
            } else {
                result = p.matcher(result).replaceAll("[REDACTED_SECRET]");
            }
        }
        return result;
    }
}
