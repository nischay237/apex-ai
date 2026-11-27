package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.EvaluationResultEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface EvaluationResultRepository extends JpaRepository<EvaluationResultEntity, UUID> {
    List<EvaluationResultEntity> findByExecutionIdOrderByCreatedAtDesc(UUID executionId);
    List<EvaluationResultEntity> findByExecutionIdInOrderByCreatedAtDesc(Collection<UUID> executionIds);
    List<EvaluationResultEntity> findByOrganizationIdOrderByCreatedAtDesc(UUID organizationId);
}
