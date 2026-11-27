package com.apexai.platform.web;

import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.entity.ApprovalEntity;
import com.apexai.platform.domain.repo.ApprovalRepository;
import com.apexai.platform.service.PlatformWorkflowService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/approvals")
public class ApprovalController {

    private final ApprovalRepository approvalRepository;
    private final PlatformWorkflowService workflowService;
    private final JwtService jwtService;

    public ApprovalController(
        ApprovalRepository approvalRepository,
        PlatformWorkflowService workflowService,
        JwtService jwtService
    ) {
        this.approvalRepository = approvalRepository;
        this.workflowService = workflowService;
        this.jwtService = jwtService;
    }

    public record ApprovalDecisionRequest(@NotBlank String decision, String comment) {}

    @GetMapping
    public List<ApprovalEntity> list(@RequestParam(required = false) String status, Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        if (status != null && !status.isBlank()) {
            return approvalRepository.findByOrganizationIdAndStatusOrderByCreatedAtDesc(
                user.organizationId(), status.trim().toUpperCase()
            );
        }
        return approvalRepository.findByOrganizationIdOrderByCreatedAtDesc(user.organizationId());
    }

    @PostMapping("/{id}/decision")
    public ApprovalEntity decide(
        @PathVariable UUID id,
        @Valid @RequestBody ApprovalDecisionRequest req,
        Authentication auth
    ) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        return workflowService.decideApproval(user, id, req.decision(), req.comment());
    }
}
