package com.apexai.platform;

import com.apexai.platform.common.HmacSigner;
import com.apexai.platform.domain.entity.UserEntity;
import com.apexai.platform.domain.repo.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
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
class AuthSecurityIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private HmacSigner hmacSigner;

    @Test
    void argon2idPasswordHashingAndLegacyBcryptCompatibility() throws Exception {
        String email = "argon2-user@apexsec.dev";
        mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", email,
                    "password", "EnterprisePass#2026",
                    "fullName", "Argon Two",
                    "organizationName", "Argon Security Org"
                ))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.success").value(true));

        UserEntity saved = userRepository.findByEmailIgnoreCase(email).orElseThrow();
        assertThat(saved.getPasswordHash()).startsWith("{argon2}$argon2id$");
        assertThat(saved.getPasswordHash()).doesNotContain("EnterprisePass");

        // Verify login works with Argon2id
        mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", email,
                    "password", "EnterprisePass#2026"
                ))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.accessToken").isNotEmpty());

        // Simulate legacy raw BCrypt password stored prior to Phase 2 upgrade
        saved.setPasswordHash(new BCryptPasswordEncoder(10).encode("LegacyBcrypt#2026"));
        userRepository.save(saved);

        mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", email,
                    "password", "LegacyBcrypt#2026"
                ))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.accessToken").isNotEmpty());
    }

    @Test
    void refreshTokenReuseDetectionRevokesEntireFamilyAndWritesSecurityAudit() throws Exception {
        MvcResult reg = mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", "reuse-test@apexsec.dev",
                    "password", "StrongPass#2026",
                    "fullName", "Reuse Tester",
                    "organizationName", "Token Family Org"
                ))))
            .andExpect(status().isCreated())
            .andReturn();

        JsonNode regData = objectMapper.readTree(reg.getResponse().getContentAsString()).get("data");
        String accessToken = regData.get("accessToken").asString();
        String refresh1 = regData.get("refreshToken").asString();

        // Legitimate rotation: R1 -> R2
        MvcResult rot1 = mockMvc.perform(post("/api/v1/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("refreshToken", refresh1))))
            .andExpect(status().isOk())
            .andReturn();
        String refresh2 = objectMapper.readTree(rot1.getResponse().getContentAsString())
            .get("data").get("refreshToken").asString();

        // Attacker replays revoked R1 -> MUST fail AND revoke entire token family (including R2!)
        mockMvc.perform(post("/api/v1/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("refreshToken", refresh1))))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"));

        // Legitimate holder tries to use R2 -> MUST now also be revoked (family compromised)
        mockMvc.perform(post("/api/v1/auth/refresh")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("refreshToken", refresh2))))
            .andExpect(status().isUnauthorized());

        // Audit log MUST contain SECURITY_REFRESH_TOKEN_REUSE
        MvcResult auditRes = mockMvc.perform(get("/api/v1/audit-logs")
                .header("Authorization", "Bearer " + accessToken))
            .andExpect(status().isOk())
            .andReturn();
        assertThat(auditRes.getResponse().getContentAsString()).contains("SECURITY_REFRESH_TOKEN_REUSE");
    }

    @Test
    void bruteForceAccountLockoutAfterFiveFailedAttempts() throws Exception {
        String email = "lockout-target@apexsec.dev";
        MvcResult reg = mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", email,
                    "password", "CorrectHorseBattery#9",
                    "fullName", "Lockout Target",
                    "organizationName", "Lockout Org"
                ))))
            .andExpect(status().isCreated())
            .andReturn();
        String ownerToken = objectMapper.readTree(reg.getResponse().getContentAsString())
            .get("data").get("accessToken").asString();

        for (int i = 0; i < 5; i++) {
            mockMvc.perform(post("/api/v1/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(objectMapper.writeValueAsString(Map.of(
                        "email", email,
                        "password", "WrongPassword!" + i
                    ))))
                .andExpect(status().isUnauthorized());
        }

        // Even the valid password is now blocked while locked
        mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", email,
                    "password", "CorrectHorseBattery#9"
                ))))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.error.message").value(org.hamcrest.Matchers.containsString("locked")));

        MvcResult auditRes = mockMvc.perform(get("/api/v1/audit-logs")
                .header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isOk())
            .andReturn();
        String auditBody = auditRes.getResponse().getContentAsString();
        assertThat(auditBody).contains("AUTH_ACCOUNT_LOCKED");
        assertThat(auditBody).contains("AUTH_LOGIN_LOCKED");
    }

    @Test
    void rbacEnforcesLeastPrivilegeForViewerDeveloperAndReviewer() throws Exception {
        // Register OWNER
        MvcResult ownerReg = mockMvc.perform(post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", "rbac-owner@apexsec.dev",
                    "password", "OwnerPass#2026",
                    "fullName", "RBAC Owner",
                    "organizationName", "RBAC Matrix Org"
                ))))
            .andExpect(status().isCreated())
            .andReturn();
        String ownerToken = objectMapper.readTree(ownerReg.getResponse().getContentAsString())
            .get("data").get("accessToken").asString();

        // Owner invites VIEWER and DEVELOPER
        mockMvc.perform(post("/api/v1/auth/organization/members")
                .header("Authorization", "Bearer " + ownerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", "rbac-viewer@apexsec.dev",
                    "password", "ViewerPass#2026",
                    "fullName", "Read Only Viewer",
                    "role", "VIEWER"
                ))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.data.role").value("VIEWER"));

        mockMvc.perform(post("/api/v1/auth/organization/members")
                .header("Authorization", "Bearer " + ownerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "email", "rbac-dev@apexsec.dev",
                    "password", "DevPass#2026",
                    "fullName", "Platform Developer",
                    "role", "DEVELOPER"
                ))))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.data.role").value("DEVELOPER"));

        // Login as VIEWER and DEVELOPER
        String viewerToken = loginAndGetToken("rbac-viewer@apexsec.dev", "ViewerPass#2026");
        String devToken = loginAndGetToken("rbac-dev@apexsec.dev", "DevPass#2026");

        // VIEWER can read projects/workflows, but MUST get 403 on mutations and org settings
        mockMvc.perform(get("/api/v1/projects").header("Authorization", "Bearer " + viewerToken))
            .andExpect(status().isOk());
        mockMvc.perform(post("/api/v1/projects")
                .header("Authorization", "Bearer " + viewerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("name", "Forbidden Project"))))
            .andExpect(status().isForbidden());
        mockMvc.perform(patch("/api/v1/auth/organization/settings")
                .header("Authorization", "Bearer " + viewerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("name", "Hijacked Org"))))
            .andExpect(status().isForbidden());

        // DEVELOPER can create projects & start executions, but MUST get 403 on org settings & approval decisions
        mockMvc.perform(post("/api/v1/projects")
                .header("Authorization", "Bearer " + devToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("name", "Dev Feature Workspace"))))
            .andExpect(status().isCreated());

        mockMvc.perform(patch("/api/v1/auth/organization/settings")
                .header("Authorization", "Bearer " + devToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("name", "Dev Cannot Change Org"))))
            .andExpect(status().isForbidden());

        // Create an execution & pending approval, then verify DEVELOPER gets 403 trying to approve it
        MvcResult wfRes = mockMvc.perform(get("/api/v1/workflows").header("Authorization", "Bearer " + devToken))
            .andExpect(status().isOk()).andReturn();
        String workflowId = objectMapper.readTree(wfRes.getResponse().getContentAsString())
            .get("data").get("items").get(0).get("id").asString();

        MvcResult execRes = mockMvc.perform(post("/api/v1/executions")
                .header("Authorization", "Bearer " + devToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "workflowId", workflowId,
                    "userRequest", "Implement pagination filter"
                ))))
            .andExpect(status().isCreated()).andReturn();
        String execId = objectMapper.readTree(execRes.getResponse().getContentAsString())
            .get("data").get("id").asString();

        String payload = objectMapper.writeValueAsString(Map.of(
            "execution_id", execId,
            "event_type", "APPROVAL_REQUEST",
            "action_type", "CREATE_PR",
            "risk_level", "MEDIUM",
            "agent_code", "swe",
            "summary", "PR approval required"
        ));
        String ts = String.valueOf(Instant.now().getEpochSecond());
        mockMvc.perform(post("/api/v1/internal/events")
                .header("X-Apex-Timestamp", ts)
                .header("X-Apex-Signature", hmacSigner.sign(ts, payload))
                .contentType(MediaType.APPLICATION_JSON)
                .content(payload))
            .andExpect(status().isAccepted());

        MvcResult appRes = mockMvc.perform(get("/api/v1/approvals?status=PENDING")
                .header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isOk()).andReturn();
        String approvalId = objectMapper.readTree(appRes.getResponse().getContentAsString())
            .get("data").get("items").get(0).get("id").asString();

        // DEVELOPER cannot self-approve a PR (requires REVIEWER+)
        mockMvc.perform(post("/api/v1/approvals/" + approvalId + "/decision")
                .header("Authorization", "Bearer " + devToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"decision\":\"APPROVED\",\"comment\":\"Attempting self-approval\"}"))
            .andExpect(status().isForbidden());

        // SSRF protection rejects cloud metadata & private cloneUrl via API
        MvcResult projRes = mockMvc.perform(get("/api/v1/projects").header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isOk()).andReturn();
        String projectId = objectMapper.readTree(projRes.getResponse().getContentAsString())
            .get("data").get("items").get(0).get("id").asString();

        mockMvc.perform(post("/api/v1/repositories")
                .header("Authorization", "Bearer " + ownerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of(
                    "projectId", projectId,
                    "owner", "attacker",
                    "name", "metadata-probe",
                    "cloneUrl", "http://169.254.169.254/latest/meta-data/"
                ))))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.success").value(false));

        // Credential key rotation endpoint requires ADMIN+ and succeeds for OWNER
        mockMvc.perform(post("/api/v1/repositories/credentials/rotate")
                .header("Authorization", "Bearer " + devToken))
            .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/v1/repositories/credentials/rotate")
                .header("Authorization", "Bearer " + ownerToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.activeKeyVersion").value("v1"));
    }

    private String loginAndGetToken(String email, String password) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("email", email, "password", password))))
            .andExpect(status().isOk())
            .andReturn();
        return objectMapper.readTree(res.getResponse().getContentAsString())
            .get("data").get("accessToken").asString();
    }
}
