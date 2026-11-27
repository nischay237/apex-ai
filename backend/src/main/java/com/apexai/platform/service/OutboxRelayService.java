package com.apexai.platform.service;

import com.apexai.platform.config.ApexProperties;
import com.apexai.platform.domain.entity.DeadLetterEventEntity;
import com.apexai.platform.domain.entity.OutboxEventEntity;
import com.apexai.platform.domain.repo.DeadLetterEventRepository;
import com.apexai.platform.domain.repo.OutboxEventRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Transactional Outbox Relay publishing durable domain commands to Apache Kafka
 * with exponential backoff retries and Dead-Letter Queue (DLQ) persistence.
 */
@Service
public class OutboxRelayService {

    private static final Logger log = LoggerFactory.getLogger(OutboxRelayService.class);
    public static final int MAX_RETRIES = 3;
    public static final String DLQ_TOPIC = "apex.dlq";

    @FunctionalInterface
    public interface EventPublisher {
        void publish(String topic, String key, String payloadJson) throws Exception;
    }

    public record RelayBatchResult(int published, int retried, int deadLettered) {}

    private final OutboxEventRepository outboxRepository;
    private final DeadLetterEventRepository dlqRepository;
    private final ApexProperties properties;
    private final ObjectProvider<KafkaTemplate<String, String>> kafkaTemplateProvider;

    public OutboxRelayService(
        OutboxEventRepository outboxRepository,
        DeadLetterEventRepository dlqRepository,
        ApexProperties properties,
        ObjectProvider<KafkaTemplate<String, String>> kafkaTemplateProvider
    ) {
        this.outboxRepository = outboxRepository;
        this.dlqRepository = dlqRepository;
        this.properties = properties;
        this.kafkaTemplateProvider = kafkaTemplateProvider;
    }

    @Scheduled(fixedDelayString = "${apex.outbox.poll-ms:5000}")
    public void scheduledRelay() {
        if (!properties.kafka().enabled()) {
            return;
        }
        KafkaTemplate<String, String> template = kafkaTemplateProvider.getIfAvailable();
        if (template == null) {
            return;
        }
        relayPendingBatch((topic, key, payload) -> template.send(topic, key, payload).get());
    }

    @Transactional
    public RelayBatchResult relayPendingBatch(EventPublisher publisher) {
        Instant now = Instant.now();
        List<OutboxEventEntity> due = outboxRepository
            .findTop50ByStatusAndNextAttemptAtLessThanEqualOrderByCreatedAtAsc("PENDING", now);

        int published = 0;
        int retried = 0;
        int deadLettered = 0;

        for (OutboxEventEntity event : due) {
            try {
                publisher.publish(event.getTopic(), event.getAggregateKey(), event.getPayloadJson());
                event.setStatus("PUBLISHED");
                event.setPublishedAt(Instant.now());
                event.setLastError(null);
                outboxRepository.save(event);
                published++;
            } catch (Exception ex) {
                int nextRetry = event.getRetryCount() + 1;
                event.setRetryCount(nextRetry);
                event.setLastError(ex.getMessage() != null ? ex.getMessage() : ex.getClass().getSimpleName());

                if (nextRetry >= MAX_RETRIES) {
                    event.setStatus("DEAD_LETTER");
                    outboxRepository.save(event);

                    DeadLetterEventEntity dlq = new DeadLetterEventEntity();
                    dlq.setSourceOutboxId(event.getId());
                    dlq.setTopic(event.getTopic());
                    dlq.setAggregateKey(event.getAggregateKey());
                    dlq.setPayloadJson(event.getPayloadJson());
                    dlq.setFailureReason(event.getLastError());
                    dlq.setRetryCount(nextRetry);
                    dlqRepository.save(dlq);
                    deadLettered++;

                    // Best-effort secondary publish to Kafka DLQ topic when Kafka is active
                    if (properties.kafka().enabled()) {
                        KafkaTemplate<String, String> template = kafkaTemplateProvider.getIfAvailable();
                        if (template != null) {
                            try {
                                template.send(DLQ_TOPIC, event.getAggregateKey(), event.getPayloadJson());
                            } catch (Exception ignored) {
                                // Already durably persisted in dead_letter_events table
                            }
                        }
                    }
                    log.error("Outbox event {} moved to DEAD_LETTER after {} retries: {}",
                        event.getId(), nextRetry, event.getLastError());
                } else {
                    long backoffSeconds = Math.min(300L, 1L << nextRetry);
                    event.setNextAttemptAt(Instant.now().plusSeconds(backoffSeconds));
                    outboxRepository.save(event);
                    retried++;
                    log.warn("Outbox event {} failed (attempt {}/{}), next retry in {}s: {}",
                        event.getId(), nextRetry, MAX_RETRIES, backoffSeconds, event.getLastError());
                }
            }
        }
        return new RelayBatchResult(published, retried, deadLettered);
    }

    @Transactional
    public OutboxEventEntity replayDeadLetter(UUID dlqId) {
        DeadLetterEventEntity dlq = dlqRepository.findById(dlqId)
            .orElseThrow(() -> new com.apexai.platform.common.ApiExceptions.NotFoundException("Dead-letter event not found"));
        OutboxEventEntity replayed = new OutboxEventEntity();
        replayed.setTopic(dlq.getTopic());
        replayed.setAggregateKey(dlq.getAggregateKey());
        replayed.setPayloadJson(dlq.getPayloadJson());
        replayed.setStatus("PENDING");
        replayed.setRetryCount(0);
        replayed.setNextAttemptAt(Instant.now());
        outboxRepository.save(replayed);

        dlq.setReplayedAt(Instant.now());
        dlqRepository.save(dlq);
        return replayed;
    }
}
