package com.apexai.platform;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.ObjectMapper;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class DeliveryLifecycleIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;

    @Test
    void fullPhases2To7LifecycleEnforcesEvidenceRcaTestIntegritySafetyAndApprovalGate() throws Exception {
        MvcResult reg = mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", "sre-delivery@apex.dev",
                    "password", "DeliveryPass#2026",
                    "fullName", "Staff SRE",
                    "organizationName", "Delivery Lifecycle Org"
                ))))
            .andExpect(status().isCreated()).andReturn();
        String token = objectMapper.readTree(reg.getResponse().getContentAsString())
            .get("data").get("accessToken").asString();

        MvcResult proj = mockMvc.perform(post("/api/v1/projects")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("name", "Core API", "description", "Lifecycle test"))))
            .andExpect(status().isCreated()).andReturn();
        String projectId = objectMapper.readTree(proj.getResponse().getContentAsString())
            .get("data").get("id").asString();

        // Phase 1: Create incident with confirmed JWT error log
        MvcResult created = mockMvc.perform(post("/api/v1/incidents")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "projectId", projectId,
                    "severity", "SEV1",
                    "title", "JWT 401 spike on employee API",
                    "affectedService", "apex-control-plane",
                    "evidence", Map.of("logSnippet", "WARN JwtAuthenticationProvider kid=v2 rejected")
                ))))
            .andExpect(status().isCreated()).andReturn();
        String incId = objectMapper.readTree(created.getResponse().getContentAsString())
            .get("data").get("id").asString();

        // Phase 2: Diagnose Root Cause
        MvcResult rcaRes = mockMvc.perform(post("/api/v1/incidents/" + incId + "/diagnose")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.incident.rcaAnalysisJson").isNotEmpty())
            .andReturn();
        assertThat(rcaRes.getResponse().getContentAsString()).contains("confirmed_facts");

        // Phase 3: Change Impact Simulator
        MvcResult impRes = mockMvc.perform(post("/api/v1/incidents/" + incId + "/impact")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.incident.impactAnalysisJson").isNotEmpty())
            .andReturn();
        assertThat(impRes.getResponse().getContentAsString()).contains("blast_radius");

        // Phase 4: Safe Fix Proposal
        MvcResult fixRes = mockMvc.perform(post("/api/v1/incidents/" + incId + "/fix-proposal")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.incident.fixProposalJson").isNotEmpty())
            .andReturn();
        assertThat(fixRes.getResponse().getContentAsString()).contains("protected_main_blocked");

        // Phase 5: Verification blocks weakened tests, passes clean diff with bounded retry
        MvcResult blockedVerify = mockMvc.perform(post("/api/v1/incidents/" + incId + "/verify")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("overrideDiff", "+@Disabled\n-@Test"))))
            .andExpect(status().isOk()).andReturn();
        assertThat(blockedVerify.getResponse().getContentAsString()).contains("BLOCKED");

        MvcResult okVerify = mockMvc.perform(post("/api/v1/incidents/" + incId + "/verify")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("simulateFirstFailure", true))))
            .andExpect(status().isOk()).andReturn();
        assertThat(okVerify.getResponse().getContentAsString()).contains("SUCCESS");

        // Phase 6: Safety detects destructive SQL (BLOCKED), then clean SQL with honest NOT_CONFIGURED benchmarks
        MvcResult badSql = mockMvc.perform(post("/api/v1/incidents/" + incId + "/safety")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("migrationSql", "ALTER TABLE users DROP COLUMN old_col;"))))
            .andExpect(status().isOk()).andReturn();
        assertThat(badSql.getResponse().getContentAsString()).contains("BLOCKED");

        MvcResult cleanSafety = mockMvc.perform(post("/api/v1/incidents/" + incId + "/safety")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("migrationSql", "-- rollback: DROP INDEX idx_ok;\nCREATE INDEX idx_ok ON incidents(trace_id);"))))
            .andExpect(status().isOk()).andReturn();
        assertThat(cleanSafety.getResponse().getContentAsString()).contains("NOT_CONFIGURED");

        // Phase 7: Release plan -> execute blocked (403) before approval -> approve -> execute returns honest NOT_CONFIGURED
        mockMvc.perform(post("/api/v1/incidents/" + incId + "/release-plan")
                .header("Authorization", "Bearer " + token))
            .andExpect(status().isOk());

        mockMvc.perform(post("/api/v1/incidents/" + incId + "/release/execute")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("environment", "STAGING"))))
            .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/incidents/" + incId + "/release/approve")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("approved", true, "comment", "Verified diff & rollback plan"))))
            .andExpect(status().isOk());

        MvcResult execRes = mockMvc.perform(post("/api/v1/incidents/" + incId + "/release/execute")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("environment", "STAGING"))))
            .andExpect(status().isOk()).andReturn();
        assertThat(execRes.getResponse().getContentAsString()).contains("NOT_CONFIGURED");
    }
}
