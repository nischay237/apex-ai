package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.IncidentTimelineEventEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.UUID;

public interface IncidentTimelineEventRepository extends JpaRepository<IncidentTimelineEventEntity, UUID> {
    List<IncidentTimelineEventEntity> findByIncidentIdAndOrganizationIdOrderByOccurredAtAsc(UUID incidentId, UUID organizationId);
}
