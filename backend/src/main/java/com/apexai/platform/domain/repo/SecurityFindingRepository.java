package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.SecurityFindingEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface SecurityFindingRepository extends JpaRepository<SecurityFindingEntity, UUID> {
    List<SecurityFindingEntity> findByExecutionIdOrderByCreatedAtDesc(UUID executionId);
    List<SecurityFindingEntity> findByExecutionIdInOrderByCreatedAtDesc(Collection<UUID> executionIds);
    List<SecurityFindingEntity> findByOrganizationIdOrderByCreatedAtDesc(UUID organizationId);
    long countByExecutionIdAndSeverityIn(UUID executionId, List<String> severities);
}
