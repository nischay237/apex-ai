package com.apexai.platform.web;

import com.apexai.platform.common.ApiExceptions;
import com.apexai.platform.common.ApiResponse;
import com.apexai.platform.common.CryptoService;
import com.apexai.platform.common.OrgRole;
import com.apexai.platform.common.PageResponse;
import com.apexai.platform.common.SsrfUrlValidator;
import com.apexai.platform.config.AiEngineClient;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.entity.RepositoryEntity;
import com.apexai.platform.domain.repo.ProjectRepository;
import com.apexai.platform.domain.repo.RepositoryJpaRepository;
import com.apexai.platform.dto.PlatformDtos.RepositoryDto;
import com.apexai.platform.mapper.PlatformDtoMapper;
import com.apexai.platform.service.AuditService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/repositories")
public class RepositoryController {

    private final RepositoryJpaRepository repoRepository;
    private final ProjectRepository projectRepository;
    private final JwtService jwtService;
    private final CryptoService cryptoService;
    private final AiEngineClient aiEngineClient;
    private final AuditService auditService;
    private final PlatformDtoMapper mapper;
    private final SsrfUrlValidator ssrfUrlValidator;

    public RepositoryController(
        RepositoryJpaRepository repoRepository,
        ProjectRepository projectRepository,
        JwtService jwtService,
        CryptoService cryptoService,
        AiEngineClient aiEngineClient,
        AuditService auditService,
        PlatformDtoMapper mapper,
        SsrfUrlValidator ssrfUrlValidator
    ) {
        this.repoRepository = repoRepository;
        this.projectRepository = projectRepository;
        this.jwtService = jwtService;
        this.cryptoService = cryptoService;
        this.aiEngineClient = aiEngineClient;
        this.auditService = auditService;
        this.mapper = mapper;
        this.ssrfUrlValidator = ssrfUrlValidator;
    }

    public record ConnectRepoRequest(
        @NotNull UUID projectId,
        @NotBlank String owner,
        @NotBlank String name,
        String cloneUrl,
        String defaultBranch,
        String accessScope,
        String accessToken
    ) {}

    public record SearchRagRequest(@NotBlank String query, Integer topK) {}

    @GetMapping
    @Transactional(readOnly = true)
    public ApiResponse<PageResponse<RepositoryDto>> list(
        @RequestParam(required = false) UUID projectId,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "50") int size,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        List<RepositoryDto> repos = (projectId != null
            ? repoRepository.findByProjectIdAndOrganizationIdOrderByCreatedAtDesc(projectId, user.organizationId())
            : repoRepository.findByOrganizationIdOrderByCreatedAtDesc(user.organizationId()))
            .stream().map(mapper::toDto).toList();
        return ApiResponse.ok(PageResponse.ofList(repos, page, size));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public ApiResponse<RepositoryDto> connect(@Valid @RequestBody ConnectRepoRequest req, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ENGINEER);

        projectRepository.findByIdAndOrganizationId(req.projectId(), user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Project not found"));

        String owner = req.owner().trim();
        String name = req.name().trim();
        String fullName = owner + "/" + name;

        RepositoryEntity repo = new RepositoryEntity();
        repo.setProjectId(req.projectId());
        repo.setOrganizationId(user.organizationId());
        repo.setOwner(owner);
        repo.setName(name);
        repo.setFullName(fullName);
        String resolvedCloneUrl = (req.cloneUrl() == null || req.cloneUrl().isBlank())
            ? "https://github.com/" + fullName + ".git"
            : req.cloneUrl().trim();
        ssrfUrlValidator.validateRepositoryCloneUrl(resolvedCloneUrl);
        repo.setCloneUrl(resolvedCloneUrl);
        repo.setDefaultBranch((req.defaultBranch() == null || req.defaultBranch().isBlank())
            ? "main" : req.defaultBranch().trim());
        repo.setAccessScope((req.accessScope() == null || req.accessScope().isBlank())
            ? "PR_ONLY" : req.accessScope().trim().toUpperCase());
        if (req.accessToken() != null && !req.accessToken().isBlank()) {
            repo.setEncryptedCredentialRef(cryptoService.encrypt(req.accessToken().trim()));
            auditService.record(
                user.organizationId(), "USER", user.userId().toString(),
                "CREDENTIAL_STORE", "REPOSITORY", repo.getId().toString(),
                "SUCCESS", Map.of("fullName", fullName), ApiResponse.currentTraceId()
            );
        }
        repoRepository.save(repo);

        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "REPOSITORY_CONNECT", "REPOSITORY", repo.getId().toString(),
            "SUCCESS", Map.of("fullName", fullName, "accessScope", repo.getAccessScope()), ApiResponse.currentTraceId()
        );
        return ApiResponse.ok(mapper.toDto(repo));
    }

    @DeleteMapping("/{id}/credential")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void revokeCredential(@PathVariable UUID id, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ADMIN);
        RepositoryEntity repo = repoRepository.findByIdAndOrganizationId(id, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Repository not found"));
        repo.setEncryptedCredentialRef(null);
        repo.setUpdatedAt(Instant.now());
        repoRepository.save(repo);
        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "CREDENTIAL_REVOKE", "REPOSITORY", repo.getId().toString(),
            "SUCCESS", Map.of("fullName", repo.getFullName()), ApiResponse.currentTraceId()
        );
    }

    @PostMapping("/credentials/rotate")
    @PreAuthorize("hasAnyRole('OWNER','ADMIN')")
    @Transactional
    public ApiResponse<Map<String, Object>> rotateOrganizationCredentials(Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ADMIN);

        List<RepositoryEntity> repos = repoRepository.findByOrganizationIdOrderByCreatedAtDesc(user.organizationId());
        int rotated = 0;
        for (RepositoryEntity repo : repos) {
            String ref = repo.getEncryptedCredentialRef();
            if (ref != null && cryptoService.needsReEncryption(ref)) {
                repo.setEncryptedCredentialRef(cryptoService.reEncrypt(ref));
                repo.setUpdatedAt(Instant.now());
                repoRepository.save(repo);
                rotated++;
            }
        }

        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "CREDENTIAL_KEY_ROTATION", "ORGANIZATION", user.organizationId().toString(),
            "SUCCESS", Map.of("activeKeyVersion", cryptoService.getActiveKeyVersion(), "rotatedCount", rotated),
            ApiResponse.currentTraceId()
        );
        return ApiResponse.ok(Map.of(
            "activeKeyVersion", cryptoService.getActiveKeyVersion(),
            "rotatedCount", rotated,
            "totalRepositories", repos.size()
        ));
    }

    @PostMapping("/{id}/index")
    @Transactional
    public ApiResponse<Map<String, Object>> triggerIndex(@PathVariable UUID id, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ENGINEER);

        RepositoryEntity repo = repoRepository.findByIdAndOrganizationId(id, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Repository not found"));

        boolean dispatched = aiEngineClient.postSigned("/api/v1/rag/index", Map.of(
            "organization_id", user.organizationId().toString(),
            "repository_id", repo.getId().toString(),
            "full_name", repo.getFullName(),
            "clone_url", repo.getCloneUrl(),
            "branch", repo.getDefaultBranch()
        ));

        repo.setStatus(dispatched ? "INDEXED" : "PENDING_INDEX");
        repo.setLastIndexedAt(Instant.now());
        repo.setUpdatedAt(Instant.now());
        repoRepository.save(repo);

        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "REPOSITORY_INDEX", "REPOSITORY", repo.getId().toString(),
            "SUCCESS", Map.of("dispatchedToAiEngine", dispatched), ApiResponse.currentTraceId()
        );
        return ApiResponse.ok(Map.of("repositoryId", repo.getId(), "status", repo.getStatus(), "dispatched", dispatched));
    }

    @PostMapping("/{id}/search")
    @Transactional(readOnly = true)
    public ApiResponse<String> searchRag(@PathVariable UUID id, @Valid @RequestBody SearchRagRequest req, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        RepositoryEntity repo = repoRepository.findByIdAndOrganizationId(id, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Repository not found"));

        String raw = aiEngineClient.postSignedForString("/api/v1/rag/search", Map.of(
            "organization_id", user.organizationId().toString(),
            "repository_id", repo.getId().toString(),
            "query", req.query(),
            "top_k", req.topK() != null ? req.topK() : 6
        ));
        return ApiResponse.ok(raw);
    }

    @GetMapping("/{id}/graph")
    @Transactional(readOnly = true)
    public ApiResponse<String> getRepositoryGraph(
        @PathVariable UUID id,
        @RequestParam(required = false) String focus,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        RepositoryEntity repo = repoRepository.findByIdAndOrganizationId(id, user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Repository not found"));

        Map<String, Object> body = focus != null && !focus.isBlank()
            ? Map.of(
                "organization_id", user.organizationId().toString(),
                "repository_id", repo.getId().toString(),
                "focus_path", focus.trim()
            )
            : Map.of(
                "organization_id", user.organizationId().toString(),
                "repository_id", repo.getId().toString()
            );

        String raw = aiEngineClient.postSignedForString("/api/v1/rag/repo-graph", body);
        return ApiResponse.ok(raw);
    }
}
