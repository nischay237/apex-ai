package com.apexai.platform;

import com.apexai.platform.common.HmacSigner;
import com.apexai.platform.domain.entity.DeadLetterEventEntity;
import com.apexai.platform.domain.entity.OutboxEventEntity;
import com.apexai.platform.domain.repo.DeadLetterEventRepository;
import com.apexai.platform.domain.repo.OutboxEventRepository;
import com.apexai.platform.service.OutboxRelayService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class DistributedOutboxIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private HmacSigner hmacSigner;
    @Autowired private OutboxEventRepository outboxRepository;
    @Autowired private DeadLetterEventRepository dlqRepository;
    @Autowired private OutboxRelayService outboxRelayService;

    @Test
    void duplicateInternalEventIdsAreDeduplicatedAndOutboxHandlesRetryDlqAndReplay() throws Exception {
        MvcResult reg = mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", "outbox-owner@apexdist.dev",
                    "password", "OutboxPass#2026",
                    "fullName", "Outbox Owner",
                    "organizationName", "Distributed Systems Org"
                ))))
            .andExpect(status().isCreated()).andReturn();
        String token = objectMapper.readTree(reg.getResponse().getContentAsString())
            .get("data").get("accessToken").asString();

        MvcResult wfRes = mockMvc.perform(get("/api/v1/workflows").header("Authorization", "Bearer " + token))
            .andExpect(status().isOk()).andReturn();
        String workflowId = objectMapper.readTree(wfRes.getResponse().getContentAsString())
            .get("data").get("items").get(0).get("id").asString();

        MvcResult execRes = mockMvc.perform(post("/api/v1/executions")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "workflowId", workflowId,
                    "userRequest", "Verify distributed outbox idempotency and DLQ replay"
                ))))
            .andExpect(status().isCreated()).andReturn();
        String execId = objectMapper.readTree(execRes.getResponse().getContentAsString())
            .get("data").get("id").asString();

        // 1. Send the EXACT same event_id twice -> must only count 500 tokens ONCE!
        Map<String, Object> tokenEvent = Map.of(
            "event_id", "evt-idempotent-token-001",
            "execution_id", execId,
            "event_type", "TOKEN_USAGE",
            "agent_code", "swe",
            "model_provider", "openai",
            "model_name", "gpt-4.1",
            "prompt_tokens", 300,
            "completion_tokens", 200,
            "total_tokens", 500,
            "cost_usd", 0.005
        );
        sendSignedEvent(tokenEvent);
        sendSignedEvent(tokenEvent);

        mockMvc.perform(get("/api/v1/analytics/overview").header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.totalTokensUsed").value(500));

        // 2. Test Outbox Relay exponential backoff -> DEAD_LETTER -> Replay -> PUBLISHED
        OutboxEventEntity poison = new OutboxEventEntity();
        poison.setTopic("apex.workflow.commands");
        poison.setAggregateKey("poison-exec-1");
        poison.setPayloadJson("{\"eventId\":\"evt-poison-1\"}");
        poison.setNextAttemptAt(Instant.now().minusSeconds(5));
        outboxRepository.save(poison);

        // Simulate 3 consecutive Kafka broker failures
        for (int attempt = 1; attempt <= OutboxRelayService.MAX_RETRIES; attempt++) {
            OutboxEventEntity current = outboxRepository.findById(poison.getId()).orElseThrow();
            current.setNextAttemptAt(Instant.now().minusSeconds(1));
            outboxRepository.save(current);

            outboxRelayService.relayPendingBatch((topic, key, payload) -> {
                if ("poison-exec-1".equals(key)) {
                    throw new RuntimeException("Simulated Kafka broker outage");
                }
            });
        }

        OutboxEventEntity afterPoison = outboxRepository.findById(poison.getId()).orElseThrow();
        assertThat(afterPoison.getStatus()).isEqualTo("DEAD_LETTER");
        assertThat(afterPoison.getRetryCount()).isEqualTo(OutboxRelayService.MAX_RETRIES);

        List<DeadLetterEventEntity> dlqs = dlqRepository.findTop100ByOrderByCreatedAtDesc();
        DeadLetterEventEntity dlqEntry = dlqs.stream()
            .filter(d -> "poison-exec-1".equals(d.getAggregateKey()))
            .findFirst().orElseThrow();

        // Replay DLQ entry and verify successful publication on recovered broker
        OutboxEventEntity replayed = outboxRelayService.replayDeadLetter(dlqEntry.getId());
        List<String> publishedKeys = new ArrayList<>();
        OutboxRelayService.RelayBatchResult res = outboxRelayService.relayPendingBatch(
            (topic, key, payload) -> publishedKeys.add(key)
        );
        assertThat(res.published()).isGreaterThanOrEqualTo(1);
        assertThat(publishedKeys).contains("poison-exec-1");
        assertThat(outboxRepository.findById(replayed.getId()).orElseThrow().getStatus()).isEqualTo("PUBLISHED");
    }

    private void sendSignedEvent(Map<String, Object> payload) throws Exception {
        String body = objectMapper.writeValueAsString(payload);
        String ts = String.valueOf(Instant.now().getEpochSecond());
        mockMvc.perform(post("/api/v1/internal/events")
                .header("X-Apex-Timestamp", ts)
                .header("X-Apex-Signature", hmacSigner.sign(ts, body))
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
            .andExpect(status().isAccepted());
    }
}
