package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.AuditEventEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.UUID;

public interface AuditEventRepository extends JpaRepository<AuditEventEntity, UUID> {
    List<AuditEventEntity> findTop200ByOrganizationIdOrderByCreatedAtDesc(UUID organizationId);
}
