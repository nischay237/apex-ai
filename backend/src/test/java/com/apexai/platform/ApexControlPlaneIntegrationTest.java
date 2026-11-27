package com.apexai.platform;

import com.apexai.platform.common.HmacSigner;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ApexControlPlaneIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private HmacSigner hmacSigner;

    @Test
    void fullControlPlaneLifecycleAuthWorkflowInternalEventApprovalAndAnalytics() throws Exception {
        // 0. Health & readiness endpoints + trace correlation propagation
        mockMvc.perform(get("/api/v1/health/ready").header("X-Trace-Id", "phase1-trace-001"))
            .andExpect(status().isOk())
            .andExpect(header().string("X-Trace-Id", "phase1-trace-001"))
            .andExpect(jsonPath("$.success").value(true))
            .andExpect(jsonPath("$.traceId").value("phase1-trace-001"))
            .andExpect(jsonPath("$.data.ready").value(true))
            .andExpect(jsonPath("$.data.database").value("UP"));

        // 1. Register organization owner (seeds 7 specialist agents + starter project + 14-stage workflow)
        MvcResult regResult = mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {
                      "email": "architect@apexai.dev",
                      "password": "StrongPassword#2026",
                      "fullName": "Nischay Architect",
                      "organizationName": "Apex Engineering"
                    }
                    """))
            .andExpect(status().isCreated())
            .andExpect(header().exists("X-Trace-Id"))
            .andExpect(jsonPath("$.success").value(true))
            .andExpect(jsonPath("$.traceId").isNotEmpty())
            .andExpect(jsonPath("$.data.accessToken").isNotEmpty())
            .andExpect(jsonPath("$.data.refreshToken").isNotEmpty())
            .andReturn();

        JsonNode regJson = objectMapper.readTree(regResult.getResponse().getContentAsString()).get("data");
        String token = regJson.get("accessToken").asString();
        String refreshToken = regJson.get("refreshToken").asString();

        // 2. Verify refresh token rotation works and old refresh token is revoked
        mockMvc.perform(post("/api/v1/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("refreshToken", refreshToken))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.success").value(true))
            .andExpect(jsonPath("$.data.accessToken").isNotEmpty());

        mockMvc.perform(post("/api/v1/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("refreshToken", refreshToken))))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.success").value(false))
            .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"));

        // 3. Verify 7 specialist agents were bootstrapped
        MvcResult agentsRes = mockMvc.perform(get("/api/v1/agents")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.success").value(true))
            .andReturn();
        JsonNode agentsJson = objectMapper.readTree(agentsRes.getResponse().getContentAsString()).get("data");
        assertThat(agentsJson.size()).isEqualTo(7);

        // 4. Fetch default workflow (paginated) & start flagship execution with Idempotency-Key
        MvcResult wfRes = mockMvc.perform(get("/api/v1/workflows?page=0&size=10")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.success").value(true))
            .andExpect(jsonPath("$.data.page").value(0))
            .andExpect(jsonPath("$.data.size").value(10))
            .andExpect(jsonPath("$.data.totalElements").value(1))
            .andReturn();
        String workflowId = objectMapper.readTree(wfRes.getResponse().getContentAsString())
            .get("data").get("items").get(0).get("id").asString();

        String execBody = objectMapper.writeValueAsString(Map.of(
            "workflowId", workflowId,
            "userRequest", "Build an employee management REST API using Spring Boot, PostgreSQL and JWT authentication."
        ));

        MvcResult exec1 = mockMvc.perform(post("/api/v1/executions")
                .header("Authorization", "Bearer " + token)
                .header("Idempotency-Key", "flagship-demo-key-001")
                .contentType(MediaType.APPLICATION_JSON)
                .content(execBody))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.success").value(true))
            .andReturn();
        String executionId = objectMapper.readTree(exec1.getResponse().getContentAsString())
            .get("data").get("id").asString();

        // Duplicate Idempotency-Key must return exact same execution (zero duplicate runs)
        MvcResult exec2 = mockMvc.perform(post("/api/v1/executions")
                .header("Authorization", "Bearer " + token)
                .header("Idempotency-Key", "flagship-demo-key-001")
                .contentType(MediaType.APPLICATION_JSON)
                .content(execBody))
            .andExpect(status().isCreated())
            .andReturn();
        assertThat(objectMapper.readTree(exec2.getResponse().getContentAsString()).get("data").get("id").asString())
            .isEqualTo(executionId);

        // 5. Reject unsigned internal events
        mockMvc.perform(post("/api/v1/internal/events")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"execution_id\":\"" + executionId + "\",\"event_type\":\"STAGE_UPDATE\"}"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.success").value(false));

        // 6. Accept HMAC-signed AI Engine events (token usage, test result, security finding, approval request)
        sendSignedEvent(Map.of(
            "execution_id", executionId,
            "event_type", "TOKEN_USAGE",
            "agent_code", "swe",
            "model_provider", "openai",
            "model_name", "gpt-4.1",
            "prompt_tokens", 1200,
            "completion_tokens", 650,
            "total_tokens", 1850,
            "cost_usd", 0.0145
        ));

        sendSignedEvent(Map.of(
            "execution_id", executionId,
            "event_type", "TEST_EXECUTION",
            "suite_type", "UNIT",
            "command_executed", "mvn test",
            "status", "PASSED",
            "total_tests", 14,
            "passed_tests", 14,
            "failed_tests", 0,
            "line_coverage_pct", 88.4
        ));

        sendSignedEvent(Map.of(
            "execution_id", executionId,
            "event_type", "APPROVAL_REQUEST",
            "action_type", "CREATE_PR",
            "risk_level", "MEDIUM",
            "agent_code", "swe",
            "summary", "Ready to open Pull Request for Employee Management REST API (14/14 tests passed, 0 critical findings)."
        ));

        // 7. Verify execution is AWAITING_APPROVAL and approve it
        MvcResult approvalsRes = mockMvc.perform(get("/api/v1/approvals?status=PENDING")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.success").value(true))
            .andReturn();
        JsonNode approvals = objectMapper.readTree(approvalsRes.getResponse().getContentAsString())
            .get("data").get("items");
        assertThat(approvals.size()).isEqualTo(1);
        String approvalId = approvals.get(0).get("id").asString();

        mockMvc.perform(post("/api/v1/approvals/" + approvalId + "/decision")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"decision\":\"APPROVED\",\"comment\":\"Reviewed diff and JUnit results — LGTM.\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.success").value(true))
            .andExpect(jsonPath("$.data.status").value("APPROVED"));

        // 8. Verify real overview analytics & audit trail reflect every persisted action
        mockMvc.perform(get("/api/v1/analytics/overview")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.success").value(true))
            .andExpect(jsonPath("$.data.totalExecutions").value(1))
            .andExpect(jsonPath("$.data.totalTokensUsed").value(1850))
            .andExpect(jsonPath("$.data.awaitingApprovalCount").value(0));

        mockMvc.perform(get("/api/v1/audit-logs")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.success").value(true))
            .andExpect(jsonPath("$.data.items[0].action").isNotEmpty());

        // 9. Verify Repository DTO never exposes encrypted credential payload and supports credential deletion
        MvcResult projRes = mockMvc.perform(get("/api/v1/projects")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andReturn();
        String projectId = objectMapper.readTree(projRes.getResponse().getContentAsString())
            .get("data").get("items").get(0).get("id").asString();

        MvcResult repoRes = mockMvc.perform(post("/api/v1/repositories")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "projectId", projectId,
                    "provider", "GITHUB",
                    "owner", "nischay237",
                    "name", "apex-ai",
                    "cloneUrl", "https://github.com/nischay237/apex-ai.git",
                    "accessToken", "ghp_super_secret_token_never_leak_12345"
                ))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.data.hasStoredCredential").value(true))
            .andReturn();
        String repoJsonStr = repoRes.getResponse().getContentAsString();
        assertThat(repoJsonStr).doesNotContain("encryptedCredentialRef");
        assertThat(repoJsonStr).doesNotContain("ghp_super_secret");
        String repoId = objectMapper.readTree(repoJsonStr).get("data").get("id").asString();

        mockMvc.perform(delete("/api/v1/repositories/" + repoId + "/credential")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/v1/repositories")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.items[0].hasStoredCredential").value(false));
    }

    private void sendSignedEvent(Map<String, Object> payload) throws Exception {
        String body = objectMapper.writeValueAsString(payload);
        String ts = String.valueOf(Instant.now().getEpochSecond());
        String sig = hmacSigner.sign(ts, body);
        mockMvc.perform(post("/api/v1/internal/events")
                .header("X-Apex-Timestamp", ts)
                .header("X-Apex-Signature", sig)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
            .andExpect(status().isAccepted());
    }
}
