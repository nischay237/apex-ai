package com.apexai.platform.config;

import com.apexai.platform.common.ApiResponse;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Tiered fixed-window rate limiter with stricter quotas on sensitive authentication endpoints.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 5)
public class RateLimitFilter extends OncePerRequestFilter {

    private final int generalLimit;
    private final int authLimit;
    private final ConcurrentHashMap<String, WindowCounter> windows = new ConcurrentHashMap<>();

    public RateLimitFilter(ApexProperties properties) {
        this.generalLimit = Math.max(30, properties.rateLimit().requestsPerMinute());
        this.authLimit = Math.max(5, properties.rateLimit().authRequestsPerMinute());
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
        throws ServletException, IOException {

        String path = request.getRequestURI();
        if (path.startsWith("/actuator/") || path.startsWith("/api/v1/internal/") || path.startsWith("/api/v1/health")) {
            filterChain.doFilter(request, response);
            return;
        }

        boolean isSensitiveAuth = path.equals("/api/v1/auth/login") || path.equals("/api/v1/auth/register");
        int limit = isSensitiveAuth ? authLimit : generalLimit;
        String bucketKey = (isSensitiveAuth ? "auth:" : "api:") + request.getRemoteAddr();
        long currentMinute = Instant.now().getEpochSecond() / 60;

        WindowCounter counter = windows.compute(bucketKey, (k, existing) -> {
            if (existing == null || existing.minuteBucket != currentMinute) {
                return new WindowCounter(currentMinute, new AtomicInteger(1));
            }
            existing.count.incrementAndGet();
            return existing;
        });

        int count = counter.count.get();
        response.setHeader("X-RateLimit-Limit", String.valueOf(limit));
        response.setHeader("X-RateLimit-Remaining", String.valueOf(Math.max(0, limit - count)));

        if (count > limit) {
            response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
            response.setHeader("Retry-After", "60");
            response.setContentType("application/json");
            String traceId = ApiResponse.currentTraceId();
            response.getWriter().write(
                "{\"success\":false,\"data\":null,\"error\":{\"code\":\"RATE_LIMIT_EXCEEDED\",\"message\":\"Too many requests. Retry later.\",\"fieldErrors\":null},\"traceId\":\"" + traceId + "\"}"
            );
            return;
        }

        filterChain.doFilter(request, response);
    }

    public void resetWindows() {
        windows.clear();
    }

    private record WindowCounter(long minuteBucket, AtomicInteger count) {}
}
