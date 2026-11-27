package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.ProjectEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ProjectRepository extends JpaRepository<ProjectEntity, UUID> {
    List<ProjectEntity> findByOrganizationIdOrderByCreatedAtDesc(UUID organizationId);
    Optional<ProjectEntity> findByIdAndOrganizationId(UUID id, UUID organizationId);
    boolean existsByOrganizationIdAndSlug(UUID organizationId, String slug);
}
