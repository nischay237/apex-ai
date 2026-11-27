package com.apexai.platform.web;

import com.apexai.platform.common.ApiExceptions;
import com.apexai.platform.common.OrgRole;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.entity.OrganizationEntity;
import com.apexai.platform.domain.entity.OrganizationMemberEntity;
import com.apexai.platform.domain.entity.UserEntity;
import com.apexai.platform.domain.repo.OrganizationMemberRepository;
import com.apexai.platform.domain.repo.OrganizationRepository;
import com.apexai.platform.domain.repo.UserRepository;
import com.apexai.platform.service.AuthService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final AuthService authService;
    private final JwtService jwtService;
    private final OrganizationRepository organizationRepository;
    private final OrganizationMemberRepository memberRepository;
    private final UserRepository userRepository;

    public AuthController(
        AuthService authService,
        JwtService jwtService,
        OrganizationRepository organizationRepository,
        OrganizationMemberRepository memberRepository,
        UserRepository userRepository
    ) {
        this.authService = authService;
        this.jwtService = jwtService;
        this.organizationRepository = organizationRepository;
        this.memberRepository = memberRepository;
        this.userRepository = userRepository;
    }

    public record RegisterRequest(
        @NotBlank @Email String email,
        @NotBlank @Size(min = 8, max = 128) String password,
        @NotBlank @Size(min = 2, max = 120) String fullName,
        String organizationName
    ) {}

    public record LoginRequest(
        @NotBlank @Email String email,
        @NotBlank String password
    ) {}

    public record RefreshRequest(@NotBlank String refreshToken) {}

    public record OrgSettingsUpdate(String name, BigDecimal monthlyBudgetUsd, String settingsJson) {}

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public AuthService.AuthTokens register(@Valid @RequestBody RegisterRequest req) {
        return authService.register(req.email(), req.password(), req.fullName(), req.organizationName());
    }

    @PostMapping("/login")
    public AuthService.AuthTokens login(@Valid @RequestBody LoginRequest req) {
        return authService.login(req.email(), req.password());
    }

    @PostMapping("/refresh")
    public AuthService.AuthTokens refresh(@Valid @RequestBody RefreshRequest req) {
        return authService.refresh(req.refreshToken());
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(@RequestBody(required = false) RefreshRequest req, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        authService.revokeRefreshToken(req != null ? req.refreshToken() : null, user);
    }

    @GetMapping("/me")
    public Map<String, Object> me(Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        OrganizationEntity org = organizationRepository.findById(user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Organization not found"));
        return Map.of(
            "user", user,
            "organization", Map.of(
                "id", org.getId(),
                "name", org.getName(),
                "slug", org.getSlug(),
                "planTier", org.getPlanTier(),
                "monthlyBudgetUsd", org.getMonthlyBudgetUsd()
            )
        );
    }

    @GetMapping("/organization/members")
    public List<Map<String, Object>> members(Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        List<OrganizationMemberEntity> memberships = memberRepository.findByOrganizationId(user.organizationId());
        List<Map<String, Object>> result = new ArrayList<>();
        for (OrganizationMemberEntity m : memberships) {
            UserEntity u = userRepository.findById(m.getUserId()).orElse(null);
            if (u != null) {
                result.add(Map.of(
                    "userId", u.getId(),
                    "email", u.getEmail(),
                    "fullName", u.getFullName(),
                    "role", m.getRole().name(),
                    "joinedAt", m.getCreatedAt()
                ));
            }
        }
        return result;
    }

    @PatchMapping("/organization/settings")
    public OrganizationEntity updateOrgSettings(@RequestBody OrgSettingsUpdate req, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ADMIN);
        OrganizationEntity org = organizationRepository.findById(user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Organization not found"));
        if (req.name() != null && !req.name().isBlank()) org.setName(req.name().trim());
        if (req.monthlyBudgetUsd() != null) org.setMonthlyBudgetUsd(req.monthlyBudgetUsd());
        if (req.settingsJson() != null) org.setSettingsJson(req.settingsJson());
        org.setUpdatedAt(Instant.now());
        return organizationRepository.save(org);
    }
}
