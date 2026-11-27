package com.apexai.platform.web;

import com.apexai.platform.common.ApiResponse;
import com.apexai.platform.common.PageResponse;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.repo.ApprovalRepository;
import com.apexai.platform.dto.PlatformDtos.ApprovalDto;
import com.apexai.platform.mapper.PlatformDtoMapper;
import com.apexai.platform.service.PlatformWorkflowService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/approvals")
public class ApprovalController {

    private final ApprovalRepository approvalRepository;
    private final PlatformWorkflowService workflowService;
    private final JwtService jwtService;
    private final PlatformDtoMapper mapper;

    public ApprovalController(
        ApprovalRepository approvalRepository,
        PlatformWorkflowService workflowService,
        JwtService jwtService,
        PlatformDtoMapper mapper
    ) {
        this.approvalRepository = approvalRepository;
        this.workflowService = workflowService;
        this.jwtService = jwtService;
        this.mapper = mapper;
    }

    public record ApprovalDecisionRequest(@NotBlank String decision, String comment) {}

    @GetMapping
    @Transactional(readOnly = true)
    public ApiResponse<PageResponse<ApprovalDto>> list(
        @RequestParam(required = false) String status,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "50") int size,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        List<ApprovalDto> items = ((status != null && !status.isBlank())
            ? approvalRepository.findByOrganizationIdAndStatusOrderByCreatedAtDesc(
                user.organizationId(), status.trim().toUpperCase())
            : approvalRepository.findByOrganizationIdOrderByCreatedAtDesc(user.organizationId()))
            .stream().map(mapper::toDto).toList();
        return ApiResponse.ok(PageResponse.ofList(items, page, size));
    }

    @PostMapping("/{id}/decision")
    public ApiResponse<ApprovalDto> decide(
        @PathVariable UUID id,
        @Valid @RequestBody ApprovalDecisionRequest req,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        return ApiResponse.ok(mapper.toDto(workflowService.decideApproval(user, id, req.decision(), req.comment())));
    }
}
