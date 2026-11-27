package com.apexai.platform.web;

import com.apexai.platform.common.ApiExceptions;
import com.apexai.platform.common.OrgRole;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.entity.WorkflowEntity;
import com.apexai.platform.domain.repo.ProjectRepository;
import com.apexai.platform.domain.repo.WorkflowRepository;
import com.apexai.platform.service.AuditService;
import com.apexai.platform.service.BootstrapService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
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

    public WorkflowController(
        WorkflowRepository workflowRepository,
        ProjectRepository projectRepository,
        JwtService jwtService,
        AuditService auditService
    ) {
        this.workflowRepository = workflowRepository;
        this.projectRepository = projectRepository;
        this.jwtService = jwtService;
        this.auditService = auditService;
    }

    public record SaveWorkflowRequest(
        @NotNull UUID projectId,
        @NotBlank String name,
        String description,
        String definitionGraphJson,
        String triggerType
    ) {}

    @GetMapping
    public List<WorkflowEntity> list(@RequestParam(required = false) UUID projectId, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        return projectId != null
            ? workflowRepository.findByProjectIdAndOrganizationIdOrderByUpdatedAtDesc(projectId, user.organizationId())
            : workflowRepository.findByOrganizationIdOrderByUpdatedAtDesc(user.organizationId());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public WorkflowEntity create(@Valid @RequestBody SaveWorkflowRequest req, Authentication auth) {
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
            "SUCCESS", Map.of("name", wf.getName()), null
        );
        return wf;
    }

    @PutMapping("/{id}")
    public WorkflowEntity update(@PathVariable UUID id, @Valid @RequestBody SaveWorkflowRequest req, Authentication auth) {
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
        return workflowRepository.save(wf);
    }
}
