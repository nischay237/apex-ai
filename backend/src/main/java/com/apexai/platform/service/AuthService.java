package com.apexai.platform.service;

import com.apexai.platform.common.ApiExceptions;
import com.apexai.platform.common.ApiResponse;
import com.apexai.platform.common.CryptoService;
import com.apexai.platform.common.OrgRole;
import com.apexai.platform.config.ApexProperties;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.entity.*;
import com.apexai.platform.domain.repo.*;
import com.apexai.platform.dto.PlatformDtos.MemberDto;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
public class AuthService {

    public static final int MAX_FAILED_LOGIN_ATTEMPTS = 5;
    public static final Duration LOCKOUT_DURATION = Duration.ofMinutes(15);

    private final UserRepository userRepository;
    private final OrganizationRepository organizationRepository;
    private final OrganizationMemberRepository memberRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final ProjectRepository projectRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final CryptoService cryptoService;
    private final ApexProperties properties;
    private final BootstrapService bootstrapService;
    private final AuditService auditService;

    public AuthService(
        UserRepository userRepository,
        OrganizationRepository organizationRepository,
        OrganizationMemberRepository memberRepository,
        RefreshTokenRepository refreshTokenRepository,
        ProjectRepository projectRepository,
        PasswordEncoder passwordEncoder,
        JwtService jwtService,
        CryptoService cryptoService,
        ApexProperties properties,
        BootstrapService bootstrapService,
        AuditService auditService
    ) {
        this.userRepository = userRepository;
        this.organizationRepository = organizationRepository;
        this.memberRepository = memberRepository;
        this.refreshTokenRepository = refreshTokenRepository;
        this.projectRepository = projectRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.cryptoService = cryptoService;
        this.properties = properties;
        this.bootstrapService = bootstrapService;
        this.auditService = auditService;
    }

    public record AuthTokens(String accessToken, String refreshToken, CurrentUser user, String organizationName) {}

    @Transactional
    public AuthTokens register(String email, String password, String fullName, String organizationName) {
        String normalizedEmail = email.trim().toLowerCase();
        if (userRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new ApiExceptions.ConflictException("An account with this email already exists");
        }

        OrganizationEntity org = new OrganizationEntity();
        String orgName = (organizationName == null || organizationName.isBlank())
            ? fullName.trim() + " Engineering"
            : organizationName.trim();
        org.setName(orgName);
        org.setSlug(slugify(orgName) + "-" + UUID.randomUUID().toString().substring(0, 6));
        organizationRepository.save(org);

        UserEntity user = new UserEntity();
        user.setEmail(normalizedEmail);
        user.setPasswordHash(passwordEncoder.encode(password));
        user.setFullName(fullName.trim());
        user.setLastLoginAt(Instant.now());
        userRepository.save(user);

        OrganizationMemberEntity member = new OrganizationMemberEntity();
        member.setOrganizationId(org.getId());
        member.setUserId(user.getId());
        member.setRole(OrgRole.OWNER);
        memberRepository.save(member);

        // Seed specialist agent departments + starter engineering project + default workflow
        bootstrapService.seedDefaultAgents(org.getId(), user.getId());

        ProjectEntity starterProject = new ProjectEntity();
        starterProject.setOrganizationId(org.getId());
        starterProject.setName("Core Engineering Platform");
        starterProject.setSlug("core-engineering");
        starterProject.setDescription("Primary autonomous software engineering workspace.");
        starterProject.setCreatedBy(user.getId());
        projectRepository.save(starterProject);
        bootstrapService.seedDefaultWorkflow(starterProject, user.getId());

        auditService.record(
            org.getId(), "USER", user.getId().toString(),
            "AUTH_REGISTER", "ORGANIZATION", org.getId().toString(),
            "SUCCESS", Map.of("email", normalizedEmail), ApiResponse.currentTraceId()
        );

        CurrentUser currentUser = new CurrentUser(user.getId(), user.getEmail(), user.getFullName(), org.getId(), OrgRole.OWNER);
        return issueTokenPair(currentUser, org.getName(), UUID.randomUUID());
    }

    @Transactional(noRollbackFor = ApiExceptions.ApiException.class)
    public AuthTokens login(String email, String password) {
        UserEntity user = userRepository.findByEmailIgnoreCase(email.trim())
            .orElseThrow(() -> new ApiExceptions.UnauthorizedException("Invalid email or password"));

        OrganizationMemberEntity membership = memberRepository.findFirstByUserIdOrderByCreatedAtAsc(user.getId())
            .orElseThrow(() -> new ApiExceptions.ForbiddenException("User has no organization membership"));

        Instant now = Instant.now();
        if (user.getLockedUntil() != null && user.getLockedUntil().isAfter(now)) {
            auditService.record(
                membership.getOrganizationId(), "USER", user.getId().toString(),
                "AUTH_LOGIN_LOCKED", "USER", user.getId().toString(),
                "BLOCKED", Map.of("email", user.getEmail(), "lockedUntil", user.getLockedUntil().toString()),
                ApiResponse.currentTraceId()
            );
            throw new ApiExceptions.UnauthorizedException("Account temporarily locked due to repeated failed login attempts");
        }

        if (!passwordEncoder.matches(password, user.getPasswordHash())) {
            int attempts = user.getFailedLoginAttempts() + 1;
            user.setFailedLoginAttempts(attempts);
            user.setUpdatedAt(now);
            if (attempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
                user.setLockedUntil(now.plus(LOCKOUT_DURATION));
                auditService.record(
                    membership.getOrganizationId(), "USER", user.getId().toString(),
                    "AUTH_ACCOUNT_LOCKED", "USER", user.getId().toString(),
                    "BLOCKED", Map.of("email", user.getEmail(), "failedAttempts", attempts),
                    ApiResponse.currentTraceId()
                );
            } else {
                auditService.record(
                    membership.getOrganizationId(), "USER", user.getId().toString(),
                    "AUTH_LOGIN_FAILED", "USER", user.getId().toString(),
                    "FAILURE", Map.of("email", user.getEmail(), "failedAttempts", attempts),
                    ApiResponse.currentTraceId()
                );
            }
            userRepository.save(user);
            throw new ApiExceptions.UnauthorizedException("Invalid email or password");
        }

        OrganizationEntity org = organizationRepository.findById(membership.getOrganizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Organization not found"));

        user.setFailedLoginAttempts(0);
        user.setLockedUntil(null);
        user.setLastLoginAt(now);
        user.setUpdatedAt(now);
        userRepository.save(user);

        auditService.record(
            org.getId(), "USER", user.getId().toString(),
            "AUTH_LOGIN", "USER", user.getId().toString(),
            "SUCCESS", Map.of("email", user.getEmail()), ApiResponse.currentTraceId()
        );

        CurrentUser currentUser = new CurrentUser(user.getId(), user.getEmail(), user.getFullName(), org.getId(), membership.getRole());
        return issueTokenPair(currentUser, org.getName(), UUID.randomUUID());
    }

    @Transactional(noRollbackFor = ApiExceptions.ApiException.class)
    public AuthTokens refresh(String rawRefreshToken) {
        String hash = cryptoService.sha256Hex(rawRefreshToken);
        RefreshTokenEntity token = refreshTokenRepository.findByTokenHash(hash)
            .orElseThrow(() -> new ApiExceptions.UnauthorizedException("Invalid refresh token"));

        Instant now = Instant.now();

        // Reuse detection: presenting an already-revoked refresh token compromises the entire token family
        if (token.getRevokedAt() != null) {
            List<RefreshTokenEntity> familyTokens = refreshTokenRepository.findByTokenFamilyId(token.getTokenFamilyId());
            for (RefreshTokenEntity familyToken : familyTokens) {
                if (familyToken.getRevokedAt() == null) {
                    familyToken.setRevokedAt(now);
                    refreshTokenRepository.save(familyToken);
                }
            }
            memberRepository.findFirstByUserIdOrderByCreatedAtAsc(token.getUserId()).ifPresent(m ->
                auditService.record(
                    m.getOrganizationId(), "USER", token.getUserId().toString(),
                    "SECURITY_REFRESH_TOKEN_REUSE", "REFRESH_TOKEN_FAMILY", token.getTokenFamilyId().toString(),
                    "BLOCKED", Map.of("revokedFamilySize", familyTokens.size()), ApiResponse.currentTraceId()
                )
            );
            throw new ApiExceptions.UnauthorizedException("Refresh token reuse detected — token family revoked");
        }

        if (token.getExpiresAt().isBefore(now)) {
            throw new ApiExceptions.UnauthorizedException("Refresh token expired");
        }

        // Rotate refresh token within the same family
        token.setRevokedAt(now);
        refreshTokenRepository.save(token);

        UserEntity user = userRepository.findById(token.getUserId())
            .orElseThrow(() -> new ApiExceptions.UnauthorizedException("User not found"));
        OrganizationMemberEntity membership = memberRepository.findFirstByUserIdOrderByCreatedAtAsc(user.getId())
            .orElseThrow(() -> new ApiExceptions.ForbiddenException("User has no organization membership"));
        OrganizationEntity org = organizationRepository.findById(membership.getOrganizationId())
            .orElseThrow(() -> new ApiExceptions.NotFoundException("Organization not found"));

        CurrentUser currentUser = new CurrentUser(user.getId(), user.getEmail(), user.getFullName(), org.getId(), membership.getRole());
        return issueTokenPair(currentUser, org.getName(), token.getTokenFamilyId());
    }

    @Transactional
    public void revokeRefreshToken(String rawRefreshToken, CurrentUser user) {
        if (rawRefreshToken != null && !rawRefreshToken.isBlank()) {
            refreshTokenRepository.findByTokenHash(cryptoService.sha256Hex(rawRefreshToken))
                .ifPresent(rt -> {
                    rt.setRevokedAt(Instant.now());
                    refreshTokenRepository.save(rt);
                });
        }
        auditService.record(
            user.organizationId(), "USER", user.userId().toString(),
            "AUTH_LOGOUT", "USER", user.userId().toString(),
            "SUCCESS", Map.of(), ApiResponse.currentTraceId()
        );
    }

    @Transactional
    public MemberDto addOrganizationMember(CurrentUser actor, String email, String password, String fullName, OrgRole targetRole) {
        jwtService.requireRole(actor, OrgRole.ADMIN);
        if (targetRole == OrgRole.OWNER && actor.role() != OrgRole.OWNER) {
            throw new ApiExceptions.ForbiddenException("Only an organization OWNER may assign the OWNER role");
        }
        String normalizedEmail = email.trim().toLowerCase();
        if (userRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new ApiExceptions.ConflictException("An account with this email already exists");
        }

        UserEntity user = new UserEntity();
        user.setEmail(normalizedEmail);
        user.setPasswordHash(passwordEncoder.encode(password));
        user.setFullName(fullName.trim());
        userRepository.save(user);

        OrganizationMemberEntity member = new OrganizationMemberEntity();
        member.setOrganizationId(actor.organizationId());
        member.setUserId(user.getId());
        member.setRole(targetRole);
        memberRepository.save(member);

        auditService.record(
            actor.organizationId(), "USER", actor.userId().toString(),
            "ORG_MEMBER_ADDED", "USER", user.getId().toString(),
            "SUCCESS", Map.of("email", normalizedEmail, "role", targetRole.name()), ApiResponse.currentTraceId()
        );

        return new MemberDto(user.getId(), user.getEmail(), user.getFullName(), member.getRole().name(), member.getCreatedAt());
    }

    private AuthTokens issueTokenPair(CurrentUser currentUser, String orgName, UUID tokenFamilyId) {
        String accessToken = jwtService.issueAccessToken(currentUser);
        String rawRefresh = UUID.randomUUID() + "." + UUID.randomUUID();

        RefreshTokenEntity rt = new RefreshTokenEntity();
        rt.setUserId(currentUser.userId());
        rt.setTokenFamilyId(tokenFamilyId);
        rt.setTokenHash(cryptoService.sha256Hex(rawRefresh));
        rt.setExpiresAt(Instant.now().plusSeconds(properties.jwt().refreshTtlSeconds()));
        refreshTokenRepository.save(rt);

        return new AuthTokens(accessToken, rawRefresh, currentUser, orgName);
    }

    private String slugify(String input) {
        return input.toLowerCase().replaceAll("[^a-z0-9]+", "-").replaceAll("(^-|-$)", "");
    }
}
