package com.apexai.platform.domain.repo;

import com.apexai.platform.common.ExecutionStatus;
import com.apexai.platform.domain.entity.WorkflowExecutionEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface WorkflowExecutionRepository extends JpaRepository<WorkflowExecutionEntity, UUID> {
    List<WorkflowExecutionEntity> findTop100ByOrganizationIdOrderByCreatedAtDesc(UUID organizationId);
    Optional<WorkflowExecutionEntity> findByIdAndOrganizationId(UUID id, UUID organizationId);
    Optional<WorkflowExecutionEntity> findByOrganizationIdAndIdempotencyKey(UUID organizationId, String idempotencyKey);
    long countByOrganizationIdAndStatus(UUID organizationId, ExecutionStatus status);
}
