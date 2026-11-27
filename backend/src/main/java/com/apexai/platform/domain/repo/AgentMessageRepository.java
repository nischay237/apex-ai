package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.AgentMessageEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.UUID;

public interface AgentMessageRepository extends JpaRepository<AgentMessageEntity, UUID> {
    List<AgentMessageEntity> findByExecutionIdOrderByCreatedAtAsc(UUID executionId);
}
