package com.apexai.platform.service;

import com.apexai.platform.common.SecretRedactor;
import com.apexai.platform.domain.entity.AuditEventEntity;
import com.apexai.platform.domain.repo.AuditEventRepository;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

import java.util.Map;
import java.util.UUID;

@Service
public class AuditService {

    private final AuditEventRepository auditRepository;
    private final SecretRedactor secretRedactor;
    private final ObjectMapper objectMapper;

    public AuditService(AuditEventRepository auditRepository, SecretRedactor secretRedactor, ObjectMapper objectMapper) {
        this.auditRepository = auditRepository;
        this.secretRedactor = secretRedactor;
        this.objectMapper = objectMapper;
    }

    public void record(
        UUID organizationId,
        String actorType,
        String actorId,
        String action,
        String resourceType,
        String resourceId,
        String outcome,
        Map<String, Object> metadata,
        String traceId
    ) {
        AuditEventEntity event = new AuditEventEntity();
        event.setOrganizationId(organizationId);
        event.setActorType(actorType);
        event.setActorId(actorId);
        event.setAction(action);
        event.setResourceType(resourceType);
        event.setResourceId(resourceId);
        event.setOutcome(outcome);
        event.setTraceId(traceId);
        try {
            String raw = metadata == null ? "{}" : objectMapper.writeValueAsString(metadata);
            event.setMetadataRedactedJson(secretRedactor.redact(raw));
        } catch (Exception ex) {
            event.setMetadataRedactedJson("{\"error\":\"serialization_failed\"}");
        }
        auditRepository.save(event);
    }
}
