package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.RepositoryEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface RepositoryJpaRepository extends JpaRepository<RepositoryEntity, UUID> {
    List<RepositoryEntity> findByOrganizationIdOrderByCreatedAtDesc(UUID organizationId);
    List<RepositoryEntity> findByProjectIdAndOrganizationIdOrderByCreatedAtDesc(UUID projectId, UUID organizationId);
    Optional<RepositoryEntity> findByIdAndOrganizationId(UUID id, UUID organizationId);
}
