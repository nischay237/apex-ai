package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.DeploymentRecordEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface DeploymentRecordRepository extends JpaRepository<DeploymentRecordEntity, UUID> {
    List<DeploymentRecordEntity> findByOrganizationIdOrderByCreatedAtDesc(UUID organizationId);
    List<DeploymentRecordEntity> findByExecutionIdOrderByCreatedAtDesc(UUID executionId);
    Optional<DeploymentRecordEntity> findByIdAndOrganizationId(UUID id, UUID organizationId);
}
