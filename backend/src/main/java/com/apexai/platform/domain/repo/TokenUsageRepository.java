package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.TokenUsageEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.UUID;

public interface TokenUsageRepository extends JpaRepository<TokenUsageEntity, UUID> {
    List<TokenUsageEntity> findByOrganizationIdOrderByRecordedAtDesc(UUID organizationId);
    List<TokenUsageEntity> findByExecutionIdOrderByRecordedAtAsc(UUID executionId);
}
