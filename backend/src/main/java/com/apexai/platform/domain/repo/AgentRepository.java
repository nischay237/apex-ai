package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.AgentEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface AgentRepository extends JpaRepository<AgentEntity, UUID> {
    List<AgentEntity> findByOrganizationIdOrderByDepartmentAsc(UUID organizationId);
    Optional<AgentEntity> findByIdAndOrganizationId(UUID id, UUID organizationId);
    Optional<AgentEntity> findByOrganizationIdAndCode(UUID organizationId, String code);
}
