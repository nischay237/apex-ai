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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class EvidenceCenterIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;

    @Test
    void evidenceCenterReportsHonestStatesValidatesSixStatesAndExportsJsonPack() throws Exception {
        MvcResult reg = mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", "evidence-owner@apex.dev",
                    "password", "EvidencePass#2026",
                    "fullName", "Evidence Lead",
                    "organizationName", "Evidence Verification Org"
                ))))
            .andExpect(status().isCreated()).andReturn();
        String token = objectMapper.readTree(reg.getResponse().getContentAsString())
            .get("data").get("accessToken").asString();

        // 1. Fresh org reports honest NOT_EXECUTED & NOT_CONFIGURED states (never fabricated PASSED!)
        MvcResult getRes = mockMvc.perform(get("/api/v1/evidence").header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.success").value(true))
            .andExpect(jsonPath("$.data.liveChecks").isArray())
            .andReturn();
        String body = getRes.getResponse().getContentAsString();
        assertThat(body).contains("NOT_EXECUTED");
        assertThat(body).contains("NOT_CONFIGURED");

        // 2. Rejects unsupported status labels
        mockMvc.perform(post("/api/v1/evidence")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "category", "BENCHMARK",
                    "title", "Invalid Status Check",
                    "status", "FAKE_GREEN",
                    "summary", "Should fail validation"
                ))))
            .andExpect(status().isBadRequest());

        // 3. Persists a real PASSED evidence artifact & exports downloadable JSON pack
        mockMvc.perform(post("/api/v1/evidence")
                .header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "category", "RAG_BENCHMARK",
                    "title", "100-Question Hybrid RAG Benchmark",
                    "status", "PASSED",
                    "summary", "Recall@1=0.94, Recall@5=1.00, MRR=0.97, 0 tenant leaks",
                    "artifactRef", "docs/evaluation/rag-benchmark-report.md"
                ))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.data.status").value("PASSED"));

        mockMvc.perform(get("/api/v1/evidence/export").header("Authorization", "Bearer " + token))
            .andExpect(status().isOk())
            .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.containsString("apex-ai-evidence-pack.json")))
            .andExpect(jsonPath("$.recordedArtifacts[0].title").value("100-Question Hybrid RAG Benchmark"));
    }
}
