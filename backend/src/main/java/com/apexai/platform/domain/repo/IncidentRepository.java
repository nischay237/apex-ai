package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.IncidentEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface IncidentRepository extends JpaRepository<IncidentEntity, UUID> {
    List<IncidentEntity> findByOrganizationIdOrderByDetectedAtDesc(UUID organizationId);
    Optional<IncidentEntity> findByIdAndOrganizationId(UUID id, UUID organizationId);
    long countByOrganizationIdAndStatus(UUID organizationId, String status);
    boolean existsByOrganizationIdAndSource(UUID organizationId, String source);
}
