package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.ApprovalEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ApprovalRepository extends JpaRepository<ApprovalEntity, UUID> {
    List<ApprovalEntity> findByOrganizationIdOrderByCreatedAtDesc(UUID organizationId);
    List<ApprovalEntity> findByOrganizationIdAndStatusOrderByCreatedAtDesc(UUID organizationId, String status);
    List<ApprovalEntity> findByExecutionIdOrderByCreatedAtDesc(UUID executionId);
    Optional<ApprovalEntity> findByIdAndOrganizationId(UUID id, UUID organizationId);
    long countByOrganizationIdAndStatus(UUID organizationId, String status);
}
