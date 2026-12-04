package com.apexai.platform.domain.repo;

import com.apexai.platform.domain.entity.DeadLetterEventEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.UUID;

public interface DeadLetterEventRepository extends JpaRepository<DeadLetterEventEntity, UUID> {
    List<DeadLetterEventEntity> findTop100ByOrderByCreatedAtDesc();
    long countByReplayedAtIsNull();
}
