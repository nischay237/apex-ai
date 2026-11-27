package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.OrganizationMemberEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface OrganizationMemberRepository extends JpaRepository<OrganizationMemberEntity, UUID> {
    Optional<OrganizationMemberEntity> findFirstByUserIdOrderByCreatedAtAsc(UUID userId);
    Optional<OrganizationMemberEntity> findByOrganizationIdAndUserId(UUID organizationId, UUID userId);
    List<OrganizationMemberEntity> findByOrganizationId(UUID organizationId);
}
