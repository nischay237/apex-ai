package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.AgentConfigurationEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AgentConfigurationRepository extends JpaRepository<AgentConfigurationEntity, UUID> {
    List<AgentConfigurationEntity> findByAgentIdOrderByVersionDesc(UUID agentId);
    Optional<AgentConfigurationEntity> findFirstByAgentIdAndActiveTrueOrderByVersionDesc(UUID agentId);
}
