package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.ToolCallEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.UUID;

public interface ToolCallRepository extends JpaRepository<ToolCallEntity, UUID> {
    List<ToolCallEntity> findByExecutionIdOrderByCreatedAtAsc(UUID executionId);
}
