package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.EvidenceRecordEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.UUID;

public interface EvidenceRecordRepository extends JpaRepository<EvidenceRecordEntity, UUID> {
    List<EvidenceRecordEntity> findTop100ByOrganizationIdOrderByCreatedAtDesc(UUID organizationId);
}
