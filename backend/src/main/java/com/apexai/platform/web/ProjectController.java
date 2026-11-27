package com.apexai.platform.web;

import com.apexai.platform.common.ApiResponse;
import com.apexai.platform.common.PageResponse;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.dto.PlatformDtos.ProjectDto;
import com.apexai.platform.service.ProjectService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.PositiveOrZero;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/projects")
public class ProjectController {

    private final ProjectService projectService;
    private final JwtService jwtService;

    public ProjectController(ProjectService projectService, JwtService jwtService) {
        this.projectService = projectService;
        this.jwtService = jwtService;
    }

    public record CreateProjectRequest(
        @NotBlank String name,
        String description,
        String defaultBranch,
        @PositiveOrZero BigDecimal monthlyBudgetUsd
    ) {}

    @GetMapping
    public ApiResponse<PageResponse<ProjectDto>> list(
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "50") int size,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        return ApiResponse.ok(projectService.list(user, page, size));
    }

    @GetMapping("/{id}")
    public ApiResponse<ProjectDto> get(@PathVariable UUID id, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        return ApiResponse.ok(projectService.get(user, id));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<ProjectDto> create(@Valid @RequestBody CreateProjectRequest req, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        return ApiResponse.ok(projectService.create(
            user, req.name(), req.description(), req.defaultBranch(), req.monthlyBudgetUsd()
        ));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable UUID id, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        projectService.delete(user, id);
    }
}
