package com.apexai.platform.common;

import org.slf4j.MDC;

import java.util.Map;

/**
 * Standardized APEX AI Control Plane API response envelope.
 */
public record ApiResponse<T>(
    boolean success,
    T data,
    ApiError error,
    String traceId
) {
    public record ApiError(
        String code,
        String message,
        Map<String, String> fieldErrors
    ) {}

    public static <T> ApiResponse<T> ok(T data) {
        return new ApiResponse<>(true, data, null, currentTraceId());
    }

    public static <T> ApiResponse<T> fail(String code, String message, Map<String, String> fieldErrors) {
        return new ApiResponse<>(false, null, new ApiError(code, message, fieldErrors), currentTraceId());
    }

    public static <T> ApiResponse<T> fail(String code, String message) {
        return fail(code, message, null);
    }

    public static String currentTraceId() {
        String id = MDC.get("apexTraceId");
        if (id == null || id.isBlank()) {
            id = MDC.get("traceId");
        }
        return (id == null || id.isBlank()) ? "trace-unassigned" : id;
    }
}
