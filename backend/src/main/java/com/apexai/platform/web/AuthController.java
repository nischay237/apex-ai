package com.apexai.platform.web;

import com.apexai.platform.common.ApiExceptions;
import com.apexai.platform.common.ApiResponse;
import com.apexai.platform.common.OrgRole;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.entity.OrganizationEntity;
import com.apexai.platform.domain.entity.OrganizationMemberEntity;
import com.apexai.platform.domain.entity.UserEntity;
import com.apexai.platform.domain.repo.OrganizationMemberRepository;
import com.apexai.platform.domain.repo.OrganizationRepository;
import com.apexai.platform.domain.repo.UserRepository;
import com.apexai.platform.dto.PlatformDtos.MemberDto;
import com.apexai.platform.dto.PlatformDtos.OrganizationDto;
import com.apexai.platform.mapper.PlatformDtoMapper;
import com.apexai.platform.service.AuthService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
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
    private final PlatformDtoMapper mapper;

    public AuthController(
        AuthService authService,
        JwtService jwtService,
        OrganizationRepository organizationRepository,
        OrganizationMemberRepository memberRepository,
        UserRepository userRepository,
        PlatformDtoMapper mapper
    ) {
        this.authService = authService;
        this.jwtService = jwtService;
        this.organizationRepository = organizationRepository;
        this.memberRepository = memberRepository;
        this.userRepository = userRepository;
        this.mapper = mapper;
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

    public record AddMemberRequest(
        @NotBlank @Email String email,
        @NotBlank @Size(min = 8, max = 128) String password,
        @NotBlank @Size(min = 2, max = 120) String fullName,
        @NotBlank String role
    ) {}

    public record MeResponse(CurrentUser user, OrganizationDto organization) {}

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public ApiResponse<AuthService.AuthTokens> register(@Valid @RequestBody RegisterRequest req) {
        return ApiResponse.ok(authService.register(req.email(), req.password(), req.fullName(), req.organizationName()));
    }

    @PostMapping("/login")
    public ApiResponse<AuthService.AuthTokens> login(@Valid @RequestBody LoginRequest req) {
        return ApiResponse.ok(authService.login(req.email(), req.password()));
    }

    @PostMapping("/refresh")
    public ApiResponse<AuthService.AuthTokens> refresh(@Valid @RequestBody RefreshRequest req) {
        return ApiResponse.ok(authService.refresh(req.refreshToken()));
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(@RequestBody(required = false) RefreshRequest req, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        authService.revokeRefreshToken(req != null ? req.refreshToken() : null, user);
    }

    @GetMapping("/me")
    @Transactional(readOnly = true)
    public ApiResponse<MeResponse> me(Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        OrganizationEntity org = organizationRepository.findById(user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Organization not found"));
        return ApiResponse.ok(new MeResponse(user, mapper.toDto(org)));
    }

    @GetMapping("/organization/members")
    @Transactional(readOnly = true)
    public ApiResponse<List<MemberDto>> members(Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        List<OrganizationMemberEntity> memberships = memberRepository.findByOrganizationId(user.organizationId());
        List<MemberDto> result = new ArrayList<>();
        for (OrganizationMemberEntity m : memberships) {
            UserEntity u = userRepository.findById(m.getUserId()).orElse(null);
            if (u != null) {
                result.add(new MemberDto(u.getId(), u.getEmail(), u.getFullName(), m.getRole().name(), m.getCreatedAt()));
            }
        }
        return ApiResponse.ok(result);
    }

    @PostMapping("/organization/members")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('OWNER','ADMIN')")
    public ApiResponse<MemberDto> addMember(@Valid @RequestBody AddMemberRequest req, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        OrgRole role;
        try {
            role = OrgRole.valueOf(req.role().trim().toUpperCase());
        } catch (IllegalArgumentException ex) {
            throw new ApiExceptions.BadRequestException("Unsupported organization role: " + req.role());
        }
        return ApiResponse.ok(authService.addOrganizationMember(user, req.email(), req.password(), req.fullName(), role));
    }

    @PatchMapping("/organization/settings")
    @PreAuthorize("hasAnyRole('OWNER','ADMIN')")
    @Transactional
    public ApiResponse<OrganizationDto> updateOrgSettings(@RequestBody OrgSettingsUpdate req, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        jwtService.requireRole(user, OrgRole.ADMIN);
        OrganizationEntity org = organizationRepository.findById(user.organizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Organization not found"));
        if (req.name() != null && !req.name().isBlank()) org.setName(req.name().trim());
        if (req.monthlyBudgetUsd() != null) org.setMonthlyBudgetUsd(req.monthlyBudgetUsd());
        if (req.settingsJson() != null) org.setSettingsJson(req.settingsJson());
        org.setUpdatedAt(Instant.now());
        return ApiResponse.ok(mapper.toDto(organizationRepository.save(org)));
    }
}
