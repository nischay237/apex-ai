package com.apexai.platform.web;

import com.apexai.platform.common.ApiExceptions;
import com.apexai.platform.common.ApiResponse;
import com.apexai.platform.common.OrgRole;
import com.apexai.platform.common.PageResponse;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.entity.WorkflowEntity;
import com.apexai.platform.domain.repo.ProjectRepository;
import com.apexai.platform.domain.repo.WorkflowRepository;
import com.apexai.platform.dto.PlatformDtos.WorkflowDto;
import com.apexai.platform.mapper.PlatformDtoMapper;
import com.apexai.platform.service.AuditService;
import com.apexai.platform.service.BootstrapService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/workflows")
public class WorkflowController {

    private final WorkflowRepository workflowRepository;
    private final ProjectRepository projectRepository;
    private final JwtService jwtService;
    private final AuditService auditService;
    private final PlatformDtoMapper mapper;

    public WorkflowController(
        WorkflowRepository workflowRepository,
        ProjectRepository projectRepository,
        JwtService jwtService,
        AuditService auditService,
        PlatformDtoMapper mapper
    ) {
        this.workflowRepository = workflowRepository;
        this.projectRepository = projectRepository;
        this.jwtService = jwtService;
        this.auditService = auditService;
        this.mapper = mapper;
    }

    public record SaveWorkflowRequest(
        @NotNull UUID projectId,
        @NotBlank String name,
        String description,
        String definitionGraphJson,
        String triggerType
    ) {}

    @GetMapping
    @Transactional(readOnly = true)
    public ApiResponse<PageResponse<WorkflowDto>> list(
        @RequestParam(required = false) UUID projectId,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "50") int size,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        List<WorkflowDto> items = (projectId != null
            ? workflowRepository.findByProjectIdAndOrganizationIdOrderByUpdatedAtDesc(projectId, user.organizationId())
            : workflowRepository.findByOrganizationIdOrderByUpdatedAtDesc(user.organizationId()))
            .stream().map(mapper::toDto).toList();
        return ApiResponse.ok(PageResponse.ofList(items, page, size));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public ApiResponse<WorkflowDto> create(@Valid @RequestBody SaveWorkflowRequest req, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ENGINEER);

        projectRepository.findByIdAndOrganizationId(req.projectId(), user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Project not found"));

        WorkflowEntity wf = new WorkflowEntity();
        wf.setOrganizationId(user.organizationId());
        wf.setProjectId(req.projectId());
        wf.setName(req.name().trim());
        wf.setDescription(req.description());
        wf.setDefinitionGraphJson((req.definitionGraphJson() == null || req.definitionGraphJson().isBlank())
            ? BootstrapService.DEFAULT_WORKFLOW_GRAPH_JSON
            : req.definitionGraphJson());
        wf.setTriggerType(req.triggerType() != null ? req.triggerType().toUpperCase() : "MANUAL");
        wf.setCreatedBy(user.userId());
        workflowRepository.save(wf);

        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "WORKFLOW_CREATE", "WORKFLOW", wf.getId().toString(),
            "SUCCESS", Map.of("name", wf.getName()), ApiResponse.currentTraceId()
        );
        return ApiResponse.ok(mapper.toDto(wf));
    }

    @PutMapping("/{id}")
    @Transactional
    public ApiResponse<WorkflowDto> update(@PathVariable UUID id, @Valid @RequestBody SaveWorkflowRequest req, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ENGINEER);

        WorkflowEntity wf = workflowRepository.findByIdAndOrganizationId(id, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Workflow not found"));

        wf.setName(req.name().trim());
        wf.setDescription(req.description());
        if (req.definitionGraphJson() != null && !req.definitionGraphJson().isBlank()) {
            wf.setDefinitionGraphJson(req.definitionGraphJson());
        }
        if (req.triggerType() != null) {
            wf.setTriggerType(req.triggerType().toUpperCase());
        }
        wf.setVersion(wf.getVersion() + 1);
        wf.setUpdatedAt(Instant.now());
        return ApiResponse.ok(mapper.toDto(workflowRepository.save(wf)));
    }
}
