package com.apexai.platform;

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

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class IncidentIntelligenceIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;

    @Test
    void incidentLifecycleEvidenceTimelineFiltersSamplesAndTenantIsolation() throws Exception {
        // Register Tenant A and create a project
        String tokenA = registerAndGetToken("inc-owner-a@apex.dev", "IncidentPass#2026", "Incident Org A");
        String projectId = createProject(tokenA, "Billing Core");

        // 1. Rejects unsupported severity cleanly
        mockMvc.perform(post("/api/v1/incidents")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "projectId", projectId,
                    "severity", "SEV99",
                    "title", "Invalid severity incident"
                ))))
            .andExpect(status().isBadRequest());

        // 2. Create incident with affectedService, traceId & structured evidence
        MvcResult createRes = mockMvc.perform(post("/api/v1/incidents")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "projectId", projectId,
                    "severity", "SEV1",
                    "title", "Payment webhook timeout surge",
                    "description", "504 errors rose to 18% on checkout callbacks",
                    "affectedService", "payment-api",
                    "source", "API",
                    "traceId", "trace-pay-504-001",
                    "evidence", Map.of("logSnippet", "ERROR GatewayTimeout on /webhooks/stripe")
                ))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.data.affectedService").value("payment-api"))
            .andExpect(jsonPath("$.data.source").value("API"))
            .andExpect(jsonPath("$.data.traceId").value("trace-pay-504-001"))
            .andReturn();
        String incidentId = objectMapper.readTree(createRes.getResponse().getContentAsString())
            .get("data").get("id").asString();

        // 3. Detail endpoint returns timeline (DETECTED) + honest observability context
        mockMvc.perform(get("/api/v1/incidents/" + incidentId)
                .header("Authorization", "Bearer " + tokenA))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.incident.id").value(incidentId))
            .andExpect(jsonPath("$.data.timeline.length()").value(1))
            .andExpect(jsonPath("$.data.timeline[0].eventType").value("DETECTED"))
            .andExpect(jsonPath("$.data.observabilityContext.prometheusStatus").value("NOT_CONFIGURED"))
            .andExpect(jsonPath("$.data.observabilityContext.distributedTracingStatus").value("CORRELATED"));

        // 4. Attach confirmed evidence + transition to TRIAGED (redacting any accidental JWT)
        String syntheticJwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyMTIzIn0.signature123456";
        MvcResult attachRes = mockMvc.perform(post("/api/v1/incidents/" + incidentId + "/evidence")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "summary", "Confirmed thread pool saturation in payment-api logs",
                    "logSnippet", "WARN Bearer " + syntheticJwt + " PoolExhausted waiting 5000ms",
                    "metricSnapshot", "p99_latency_ms=4920, error_rate=0.18",
                    "nextStatus", "TRIAGED"
                ))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.incident.status").value("TRIAGED"))
            .andExpect(jsonPath("$.data.timeline.length()").value(2))
            .andExpect(jsonPath("$.data.timeline[1].eventType").value("STATUS_TRIAGED"))
            .andReturn();
        assertThat(attachRes.getResponse().getContentAsString()).doesNotContain(syntheticJwt);
        assertThat(attachRes.getResponse().getContentAsString()).contains("[REDACTED_SECRET]");

        // 5. Filter by severity + affected service
        mockMvc.perform(get("/api/v1/incidents?severity=SEV1&service=payment")
                .header("Authorization", "Bearer " + tokenA))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.items.length()").value(1))
            .andExpect(jsonPath("$.data.items[0].id").value(incidentId));

        // 6. Seed sample demo incidents idempotently (3 samples, no duplicates on second call)
        mockMvc.perform(post("/api/v1/incidents/samples")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("projectId", projectId))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.data.length()").value(3))
            .andExpect(jsonPath("$.data[0].source").value("SAMPLE"));

        mockMvc.perform(post("/api/v1/incidents/samples")
                .header("Authorization", "Bearer " + tokenA)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("projectId", projectId))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.data.length()").value(3));

        // 7. Cross-tenant 404 isolation for detail & evidence endpoints
        String tokenB = registerAndGetToken("inc-owner-b@apex.dev", "IncidentPass#2026", "Incident Org B");
        mockMvc.perform(get("/api/v1/incidents/" + incidentId)
                .header("Authorization", "Bearer " + tokenB))
            .andExpect(status().isNotFound());

        mockMvc.perform(post("/api/v1/incidents/" + incidentId + "/evidence")
                .header("Authorization", "Bearer " + tokenB)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("summary", "Unauthorized probe"))))
            .andExpect(status().isNotFound());
    }

    private String registerAndGetToken(String email, String password, String orgName) throws Exception {
        MvcResult reg = mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", email,
                    "password", password,
                    "fullName", "Incident Engineer",
                    "organizationName", orgName
                ))))
            .andExpect(status().isCreated()).andReturn();
        return objectMapper.readTree(reg.getResponse().getContentAsString())
            .get("data").get("accessToken").asString();
    }

    private String createProject(String token, String name) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/projects")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "name", name,
                    "description", "Phase 1 Incident Intelligence project"
                ))))
            .andExpect(status().isCreated()).andReturn();
        JsonNode root = objectMapper.readTree(res.getResponse().getContentAsString());
        return root.get("data").get("id").asString();
    }
}
