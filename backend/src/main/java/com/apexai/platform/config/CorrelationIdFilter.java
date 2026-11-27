package com.apexai.platform.config;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.UUID;

/**
 * Propagates or generates a correlation/trace ID on every HTTP request, binds it to SLF4J MDC,
 * and returns it in the X-Trace-Id header for distributed traceability.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class CorrelationIdFilter extends OncePerRequestFilter {

    public static final String TRACE_HEADER = "X-Trace-Id";
    public static final String CORRELATION_HEADER = "X-Correlation-Id";

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
        throws ServletException, IOException {

        String incoming = request.getHeader(TRACE_HEADER);
        if (incoming == null || incoming.isBlank()) {
            incoming = request.getHeader(CORRELATION_HEADER);
        }
        String traceId = (incoming != null && incoming.matches("[A-Za-z0-9\\-_]{8,64}"))
            ? incoming
            : "trace-" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);

        MDC.put("apexTraceId", traceId);
        MDC.put("traceId", traceId);
        response.setHeader(TRACE_HEADER, traceId);
        try {
            filterChain.doFilter(request, response);
        } finally {
            TenantContext.clear();
            MDC.remove("apexTraceId");
            MDC.remove("traceId");
            MDC.remove("orgId");
        }
    }
}
