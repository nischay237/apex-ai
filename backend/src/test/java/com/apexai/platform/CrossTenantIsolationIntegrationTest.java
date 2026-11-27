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
class CrossTenantIsolationIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private HmacSigner hmacSigner;

    @Test
    void tenantBCannotReadModifyOrDiscoverAnyResourceBelongingToTenantA() throws Exception {
        String tokenA = registerOrg("owner-a@tenant-alpha.dev", "Tenant Alpha Inc");
        String tokenB = registerOrg("owner-b@tenant-beta.dev", "Tenant Beta Corp");

        // Tenant A creates project, repository with credential, execution, verification records, approval & incident
        MvcResult projRes = mockMvc.perform(post("/api/v1/projects")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("name", "Alpha Confidential Core"))))
            .andExpect(status().isCreated()).andReturn();
        String projectA = objectMapper.readTree(projRes.getResponse().getContentAsString()).get("data").get("id").asString();

        MvcResult repoRes = mockMvc.perform(post("/api/v1/repositories")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "projectId", projectA,
                    "provider", "GITHUB",
                    "owner", "alpha-org",
                    "name", "secret-core",
                    "cloneUrl", "https://github.com/alpha-org/secret-core.git",
                    "accessToken", "ghp_alpha_only_secret_token_999"
                ))))
            .andExpect(status().isCreated()).andReturn();
        String repoA = objectMapper.readTree(repoRes.getResponse().getContentAsString()).get("data").get("id").asString();

        MvcResult wfRes = mockMvc.perform(get("/api/v1/workflows").header("Authorization", "Bearer " + tokenA))
            .andExpect(status().isOk()).andReturn();
        String workflowA = objectMapper.readTree(wfRes.getResponse().getContentAsString())
            .get("data").get("items").get(0).get("id").asString();

        MvcResult execRes = mockMvc.perform(post("/api/v1/executions")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "workflowId", workflowA,
                    "repositoryId", repoA,
                    "userRequest", "Confidential Alpha payroll engine update"
                ))))
            .andExpect(status().isCreated()).andReturn();
        String execA = objectMapper.readTree(execRes.getResponse().getContentAsString()).get("data").get("id").asString();

        // Populate Tenant A test, security finding, evaluation, and approval via HMAC-signed events
        sendSignedEvent(Map.of(
            "execution_id", execA,
            "event_type", "TEST_EXECUTION",
            "suite_type", "UNIT",
            "command_executed", "pytest",
            "status", "PASSED",
            "total_tests", 8,
            "passed_tests", 8,
            "failed_tests", 0
        ));
        sendSignedEvent(Map.of(
            "execution_id", execA,
            "event_type", "SECURITY_FINDING",
            "scanner", "SEMGREP",
            "rule_id", "ALPHA-001",
            "severity", "HIGH",
            "category", "INJECTION",
            "title", "Alpha Private Finding"
        ));
        sendSignedEvent(Map.of(
            "execution_id", execA,
            "event_type", "EVALUATION_RESULT",
            "dataset_name", "alpha-eval",
            "evaluator_type", "DETERMINISTIC",
            "metric_name", "correctness",
            "score", 0.94,
            "threshold", 0.80,
            "passed", true
        ));
        sendSignedEvent(Map.of(
            "execution_id", execA,
            "event_type", "APPROVAL_REQUEST",
            "action_type", "CREATE_PR",
            "risk_level", "HIGH",
            "agent_code", "swe",
            "summary", "Alpha confidential PR"
        ));

        MvcResult appRes = mockMvc.perform(get("/api/v1/approvals?status=PENDING")
                .header("Authorization", "Bearer " + tokenA))
            .andExpect(status().isOk()).andReturn();
        String approvalA = objectMapper.readTree(appRes.getResponse().getContentAsString())
            .get("data").get("items").get(0).get("id").asString();

        MvcResult incRes = mockMvc.perform(post("/api/v1/incidents")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "projectId", projectA,
                    "title", "Alpha Prod Outage",
                    "severity", "SEV1",
                    "symptoms", "Elevated 500 error rate on Alpha billing"
                ))))
            .andExpect(status().isCreated()).andReturn();
        String incidentA = objectMapper.readTree(incRes.getResponse().getContentAsString())
            .get("data").get("id").asString();

        // === NEGATIVE CROSS-TENANT ISOLATION ASSERTIONS FOR TENANT B ===
        // 1. Direct resource access MUST return 404 (never 200 and never leaking tenant A data)
        mockMvc.perform(get("/api/v1/projects/" + projectA).header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/v1/projects/" + projectA).header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isNotFound());
        mockMvc.perform(delete("/api/v1/repositories/" + repoA + "/credential").header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/v1/repositories/" + repoA + "/index").header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/executions/" + execA).header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/v1/executions/" + execA + "/cancel").header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/v1/approvals/" + approvalA + "/decision")
                .header("Authorization", "Bearer " + tokenB)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"decision\":\"APPROVED\",\"comment\":\"Cross-tenant hijack attempt\"}"))
            .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/tests?executionId=" + execA).header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/security/findings?executionId=" + execA).header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/evaluations?executionId=" + execA).header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/v1/incidents/" + incidentA + "/resolve")
                .header("Authorization", "Bearer " + tokenB)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"summary\":\"Hijack\"}"))
            .andExpect(status().isNotFound());

        // 2. Collection endpoints for Tenant B MUST contain ZERO Tenant A records
        assertEmptyCollection("/api/v1/repositories", tokenB);
        assertEmptyCollection("/api/v1/executions", tokenB);
        assertEmptyCollection("/api/v1/approvals", tokenB);
        assertEmptyCollection("/api/v1/tests", tokenB);
        assertEmptyCollection("/api/v1/security/findings", tokenB);
        assertEmptyCollection("/api/v1/evaluations", tokenB);
        assertEmptyCollection("/api/v1/incidents", tokenB);

        // 3. Tenant B analytics overview MUST report zero counts for Tenant A activity
        mockMvc.perform(get("/api/v1/analytics/overview").header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.totalExecutions").value(0))
            .andExpect(jsonPath("$.data.awaitingApprovalCount").value(0))
            .andExpect(jsonPath("$.data.openIncidents").value(0))
            .andExpect(jsonPath("$.data.connectedRepositories").value(0));

        // 4. Tenant A still sees its own records intact
        MvcResult findingsA = mockMvc.perform(get("/api/v1/security/findings").header("Authorization", "Bearer " + tokenA))
            .andExpect(status().isOk()).andReturn();
        assertThat(findingsA.getResponse().getContentAsString()).contains("Alpha Private Finding");
    }

    private void assertEmptyCollection(String path, String token) throws Exception {
        MvcResult res = mockMvc.perform(get(path).header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andReturn();
        JsonNode items = objectMapper.readTree(res.getResponse().getContentAsString()).get("data").get("items");
        assertThat(items.size()).as("Expected empty collection at " + path).isEqualTo(0);
    }

    private String registerOrg(String email, String orgName) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", email,
                    "password", "TenantStrong#2026",
                    "fullName", orgName + " Owner",
                    "organizationName", orgName
                ))))
            .andExpect(status().isCreated())
            .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString()).get("data").get("accessToken").asString();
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
