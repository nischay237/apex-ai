package com.apexai.platform.service;

import com.apexai.platform.common.ApiExceptions;
import com.apexai.platform.common.ApiResponse;
import com.apexai.platform.common.OrgRole;
import com.apexai.platform.common.PageResponse;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.entity.ProjectEntity;
import com.apexai.platform.domain.repo.ProjectRepository;
import com.apexai.platform.dto.PlatformDtos.ProjectDto;
import com.apexai.platform.mapper.PlatformDtoMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class ProjectService {

    private final ProjectRepository projectRepository;
    private final JwtService jwtService;
    private final BootstrapService bootstrapService;
    private final AuditService auditService;
    private final PlatformDtoMapper mapper;

    public ProjectService(
        ProjectRepository projectRepository,
        JwtService jwtService,
        BootstrapService bootstrapService,
        AuditService auditService,
        PlatformDtoMapper mapper
    ) {
        this.projectRepository = projectRepository;
        this.jwtService = jwtService;
        this.bootstrapService = bootstrapService;
        this.auditService = auditService;
        this.mapper = mapper;
    }

    @Transactional(readOnly = true)
    public PageResponse<ProjectDto> list(CurrentUser user, int page, int size) {
        List<ProjectDto> items = projectRepository.findByOrganizationIdOrderByCreatedAtDesc(user.organizationId())
            .stream().map(mapper::toDto).toList();
        return PageResponse.ofList(items, page, size);
    }

    @Transactional(readOnly = true)
    public ProjectDto get(CurrentUser user, UUID id) {
        ProjectEntity entity = projectRepository.findByIdAndOrganizationId(id, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Project not found"));
        return mapper.toDto(entity);
    }

    @Transactional
    public ProjectDto create(CurrentUser user, String name, String description, String defaultBranch, BigDecimal monthlyBudgetUsd) {
        jwtService.requireRole(user, OrgRole.ENGINEER);

        String slug = name.toLowerCase().replaceAll("[^a-z0-9]+", "-").replaceAll("(^-|-$)", "");
        if (projectRepository.existsByOrganizationIdAndSlug(user.organizationId(), slug)) {
            slug = slug + "-" + UUID.randomUUID().toString().substring(0, 5);
        }

        ProjectEntity project = new ProjectEntity();
        project.setOrganizationId(user.organizationId());
        project.setName(name.trim());
        project.setSlug(slug);
        project.setDescription(description);
        if (defaultBranch != null && !defaultBranch.isBlank()) {
            project.setDefaultBranch(defaultBranch.trim());
        }
        if (monthlyBudgetUsd != null) {
            project.setMonthlyBudgetUsd(monthlyBudgetUsd);
        }
        project.setCreatedBy(user.userId());
        projectRepository.save(project);

        bootstrapService.seedDefaultWorkflow(project, user.userId());
        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "PROJECT_CREATE", "PROJECT", project.getId().toString(),
            "SUCCESS", Map.of("name", project.getName(), "slug", slug), ApiResponse.currentTraceId()
        );
        return mapper.toDto(project);
    }

    @Transactional
    public void delete(CurrentUser user, UUID id) {
        jwtService.requireRole(user, OrgRole.ADMIN);
        ProjectEntity project = projectRepository.findByIdAndOrganizationId(id, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Project not found"));
        project.setUpdatedAt(Instant.now());
        projectRepository.delete(project);
        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "PROJECT_DELETE", "PROJECT", id.toString(),
            "SUCCESS", Map.of("name", project.getName()), ApiResponse.currentTraceId()
        );
    }
}
