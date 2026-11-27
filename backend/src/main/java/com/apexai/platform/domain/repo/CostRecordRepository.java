package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.CostRecordEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.UUID;

public interface CostRecordRepository extends JpaRepository<CostRecordEntity, UUID> {
    List<CostRecordEntity> findByOrganizationIdOrderByRecordedAtDesc(UUID organizationId);
    List<CostRecordEntity> findByExecutionIdOrderByRecordedAtAsc(UUID executionId);
}
