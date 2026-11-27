package com.apexai.platform.common;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * Versioned distributed event envelope shared across Kafka topics and internal webhook relays.
 */
public record EventEnvelope(
    String schemaVersion,
    String eventId,
    String eventType,
    String aggregateKey,
    String traceId,
    Instant occurredAt,
    Map<String, Object> payload
) {
    public static EventEnvelope v1(String eventType, String aggregateKey, String traceId, Map<String, Object> payload) {
        return new EventEnvelope(
            "1.0",
            "evt-" + UUID.randomUUID(),
            eventType,
            aggregateKey,
            traceId != null ? traceId : ApiResponse.currentTraceId(),
            Instant.now(),
            payload
        );
    }
}
