package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.SecurityFindingEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.UUID;

public interface SecurityFindingRepository extends JpaRepository<SecurityFindingEntity, UUID> {
    List<SecurityFindingEntity> findByExecutionIdOrderByCreatedAtDesc(UUID executionId);
    List<SecurityFindingEntity> findTop200ByOrderByCreatedAtDesc();
}
