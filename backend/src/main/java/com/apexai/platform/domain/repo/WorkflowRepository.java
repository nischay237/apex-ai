package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.WorkflowEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface WorkflowRepository extends JpaRepository<WorkflowEntity, UUID> {
    List<WorkflowEntity> findByOrganizationIdOrderByUpdatedAtDesc(UUID organizationId);
    List<WorkflowEntity> findByProjectIdAndOrganizationIdOrderByUpdatedAtDesc(UUID projectId, UUID organizationId);
    Optional<WorkflowEntity> findByIdAndOrganizationId(UUID id, UUID organizationId);
}
