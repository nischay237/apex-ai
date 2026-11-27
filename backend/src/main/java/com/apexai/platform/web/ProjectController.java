package com.apexai.platform.web;

import com.apexai.platform.common.ApiExceptions;
import com.apexai.platform.common.OrgRole;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.entity.ProjectEntity;
import com.apexai.platform.domain.repo.ProjectRepository;
import com.apexai.platform.service.AuditService;
import com.apexai.platform.service.BootstrapService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/projects")
public class ProjectController {

    private final ProjectRepository projectRepository;
    private final JwtService jwtService;
    private final BootstrapService bootstrapService;
    private final AuditService auditService;

    public ProjectController(
        ProjectRepository projectRepository,
        JwtService jwtService,
        BootstrapService bootstrapService,
        AuditService auditService
    ) {
        this.projectRepository = projectRepository;
        this.jwtService = jwtService;
        this.bootstrapService = bootstrapService;
        this.auditService = auditService;
    }

    public record CreateProjectRequest(
        @NotBlank String name,
        String description,
        String defaultBranch,
        BigDecimal monthlyBudgetUsd
    ) {}

    @GetMapping
    public List<ProjectEntity> list(Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        return projectRepository.findByOrganizationIdOrderByCreatedAtDesc(user.organizationId());
    }

    @GetMapping("/{id}")
    public ProjectEntity get(@PathVariable UUID id, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        return projectRepository.findByIdAndOrganizationId(id, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Project not found"));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ProjectEntity create(@Valid @RequestBody CreateProjectRequest req, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ENGINEER);

        String slug = req.name().toLowerCase().replaceAll("[^a-z0-9]+", "-").replaceAll("(^-|-$)", "");
        if (projectRepository.existsByOrganizationIdAndSlug(user.organizationId(), slug)) {
            slug = slug + "-" + UUID.randomUUID().toString().substring(0, 5);
        }

        ProjectEntity project = new ProjectEntity();
        project.setOrganizationId(user.organizationId());
        project.setName(req.name().trim());
        project.setSlug(slug);
        project.setDescription(req.description());
        if (req.defaultBranch() != null && !req.defaultBranch().isBlank()) {
            project.setDefaultBranch(req.defaultBranch().trim());
        }
        if (req.monthlyBudgetUsd() != null) {
            project.setMonthlyBudgetUsd(req.monthlyBudgetUsd());
        }
        project.setCreatedBy(user.userId());
        projectRepository.save(project);

        bootstrapService.seedDefaultWorkflow(project, user.userId());
        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "PROJECT_CREATE", "PROJECT", project.getId().toString(),
            "SUCCESS", Map.of("name", project.getName(), "slug", slug), null
        );
        return project;
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID id, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ADMIN);
        ProjectEntity project = projectRepository.findByIdAndOrganizationId(id, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Project not found"));
        project.setUpdatedAt(Instant.now());
        projectRepository.delete(project);
        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "PROJECT_DELETE", "PROJECT", id.toString(),
            "SUCCESS", Map.of("name", project.getName()), null
        );
    }
}
