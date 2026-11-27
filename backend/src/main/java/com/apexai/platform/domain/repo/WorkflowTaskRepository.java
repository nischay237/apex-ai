package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.WorkflowTaskEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface WorkflowTaskRepository extends JpaRepository<WorkflowTaskEntity, UUID> {
    List<WorkflowTaskEntity> findByExecutionIdOrderByCreatedAtAsc(UUID executionId);
    Optional<WorkflowTaskEntity> findByExecutionIdAndIdempotencyKey(UUID executionId, String idempotencyKey);
}
