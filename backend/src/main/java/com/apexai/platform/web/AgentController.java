package com.apexai.platform.web;

import com.apexai.platform.common.ApiExceptions;
import com.apexai.platform.common.ApiResponse;
import com.apexai.platform.common.CryptoService;
import com.apexai.platform.common.OrgRole;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.entity.AgentConfigurationEntity;
import com.apexai.platform.domain.entity.AgentEntity;
import com.apexai.platform.domain.repo.AgentConfigurationRepository;
import com.apexai.platform.domain.repo.AgentRepository;
import com.apexai.platform.dto.PlatformDtos.AgentConfigDto;
import com.apexai.platform.dto.PlatformDtos.AgentSummaryDto;
import com.apexai.platform.mapper.PlatformDtoMapper;
import com.apexai.platform.service.AuditService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api/v1/agents")
public class AgentController {

    private final AgentRepository agentRepository;
    private final AgentConfigurationRepository configRepository;
    private final JwtService jwtService;
    private final CryptoService cryptoService;
    private final AuditService auditService;
    private final PlatformDtoMapper mapper;

    public AgentController(
        AgentRepository agentRepository,
        AgentConfigurationRepository configRepository,
        JwtService jwtService,
        CryptoService cryptoService,
        AuditService auditService,
        PlatformDtoMapper mapper
    ) {
        this.agentRepository = agentRepository;
        this.configRepository = configRepository;
        this.jwtService = jwtService;
        this.cryptoService = cryptoService;
        this.auditService = auditService;
        this.mapper = mapper;
    }

    public record CreateAgentConfigRequest(
        @NotBlank String modelProvider,
        @NotBlank String modelName,
        Double temperature,
        Integer maxTokens,
        Integer maxToolCalls,
        Integer maxIterations,
        Integer timeoutSeconds,
        @NotBlank String systemPrompt,
        String allowedToolsJson
    ) {}

    @GetMapping
    @Transactional(readOnly = true)
    public ApiResponse<List<AgentSummaryDto>> listAgents(Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        List<AgentEntity> agents = agentRepository.findByOrganizationIdOrderByDepartmentAsc(user.organizationId());
        List<AgentSummaryDto> response = new ArrayList<>();
        for (AgentEntity agent : agents) {
            AgentConfigurationEntity activeCfg = configRepository
                .findFirstByAgentIdAndActiveTrueOrderByVersionDesc(agent.getId())
                .orElse(null);
            int versions = configRepository.findByAgentIdOrderByVersionDesc(agent.getId()).size();
            response.add(new AgentSummaryDto(mapper.toDto(agent), mapper.toDto(activeCfg), versions));
        }
        return ApiResponse.ok(response);
    }

    @GetMapping("/{agentId}/configs")
    @Transactional(readOnly = true)
    public ApiResponse<List<AgentConfigDto>> listConfigs(@PathVariable UUID agentId, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        agentRepository.findByIdAndOrganizationId(agentId, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Agent not found"));
        return ApiResponse.ok(
            configRepository.findByAgentIdOrderByVersionDesc(agentId).stream().map(mapper::toDto).toList()
        );
    }

    @PostMapping("/{agentId}/configs")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public ApiResponse<AgentConfigDto> createVersionedConfig(
        @PathVariable UUID agentId,
        @Valid @RequestBody CreateAgentConfigRequest req,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ADMIN);

        AgentEntity agent = agentRepository.findByIdAndOrganizationId(agentId, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Agent not found"));

        List<AgentConfigurationEntity> existing = configRepository.findByAgentIdOrderByVersionDesc(agentId);
        int nextVersion = existing.isEmpty() ? 1 : existing.get(0).getVersion() + 1;
        for (AgentConfigurationEntity old : existing) {
            if (old.isActive()) {
                old.setActive(false);
                configRepository.save(old);
            }
        }

        AgentConfigurationEntity cfg = new AgentConfigurationEntity();
        cfg.setAgentId(agentId);
        cfg.setVersion(nextVersion);
        cfg.setModelProvider(req.modelProvider().trim());
        cfg.setModelName(req.modelName().trim());
        cfg.setTemperature(req.temperature() != null ? req.temperature() : 0.1);
        cfg.setMaxTokens(req.maxTokens() != null ? req.maxTokens() : 4096);
        cfg.setMaxToolCalls(req.maxToolCalls() != null ? req.maxToolCalls() : 25);
        cfg.setMaxIterations(req.maxIterations() != null ? req.maxIterations() : 12);
        cfg.setTimeoutSeconds(req.timeoutSeconds() != null ? req.timeoutSeconds() : 180);
        cfg.setSystemPrompt(req.systemPrompt());
        cfg.setPromptHash(cryptoService.sha256Hex(req.systemPrompt()));
        cfg.setAllowedToolsJson(req.allowedToolsJson() != null ? req.allowedToolsJson() : "[]");
        cfg.setActive(true);
        cfg.setCreatedBy(user.userId());
        configRepository.save(cfg);

        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "AGENT_CONFIG_VERSION_CREATE", "AGENT", agent.getId().toString(),
            "SUCCESS", Map.of("agentCode", agent.getCode(), "version", nextVersion, "model", cfg.getModelName()),
            ApiResponse.currentTraceId()
        );
        return ApiResponse.ok(mapper.toDto(cfg));
    }
}
