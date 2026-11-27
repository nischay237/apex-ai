package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.TestExecutionEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface TestExecutionRepository extends JpaRepository<TestExecutionEntity, UUID> {
    List<TestExecutionEntity> findByExecutionIdOrderByCreatedAtDesc(UUID executionId);
    List<TestExecutionEntity> findByExecutionIdInOrderByCreatedAtDesc(Collection<UUID> executionIds);
    List<TestExecutionEntity> findByOrganizationIdOrderByCreatedAtDesc(UUID organizationId);
}
