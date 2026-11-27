package com.apexai.platform.web;

import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.entity.EvaluationResultEntity;
import com.apexai.platform.domain.entity.SecurityFindingEntity;
import com.apexai.platform.domain.entity.TestExecutionEntity;
import com.apexai.platform.domain.entity.WorkflowExecutionEntity;
import com.apexai.platform.domain.repo.EvaluationResultRepository;
import com.apexai.platform.domain.repo.SecurityFindingRepository;
import com.apexai.platform.domain.repo.TestExecutionRepository;
import com.apexai.platform.domain.repo.WorkflowExecutionRepository;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/v1")
public class VerificationController {

    private final TestExecutionRepository testRepository;
    private final SecurityFindingRepository securityRepository;
    private final EvaluationResultRepository evaluationRepository;
    private final WorkflowExecutionRepository executionRepository;
    private final JwtService jwtService;

    public VerificationController(
        TestExecutionRepository testRepository,
        SecurityFindingRepository securityRepository,
        EvaluationResultRepository evaluationRepository,
        WorkflowExecutionRepository executionRepository,
        JwtService jwtService
    ) {
        this.testRepository = testRepository;
        this.securityRepository = securityRepository;
        this.evaluationRepository = evaluationRepository;
        this.executionRepository = executionRepository;
        this.jwtService = jwtService;
    }

    @GetMapping("/tests")
    public List<TestExecutionEntity> listTests(@RequestParam(required = false) UUID executionId, Authentication auth) {
        Set<UUID> orgExecIds = orgExecutionIds(auth);
        if (executionId != null && orgExecIds.contains(executionId)) {
            return testRepository.findByExecutionIdOrderByCreatedAtDesc(executionId);
        }
        return testRepository.findTop100ByOrderByCreatedAtDesc().stream()
            .filter(t -> orgExecIds.contains(t.getExecutionId()))
            .toList();
    }

    @GetMapping("/security/findings")
    public List<SecurityFindingEntity> listFindings(@RequestParam(required = false) UUID executionId, Authentication auth) {
        Set<UUID> orgExecIds = orgExecutionIds(auth);
        if (executionId != null && orgExecIds.contains(executionId)) {
            return securityRepository.findByExecutionIdOrderByCreatedAtDesc(executionId);
        }
        return securityRepository.findTop200ByOrderByCreatedAtDesc().stream()
            .filter(f -> orgExecIds.contains(f.getExecutionId()))
            .toList();
    }

    @GetMapping("/evaluations")
    public List<EvaluationResultEntity> listEvaluations(@RequestParam(required = false) UUID executionId, Authentication auth) {
        Set<UUID> orgExecIds = orgExecutionIds(auth);
        if (executionId != null && orgExecIds.contains(executionId)) {
            return evaluationRepository.findByExecutionIdOrderByCreatedAtDesc(executionId);
        }
        return evaluationRepository.findTop200ByOrderByCreatedAtDesc().stream()
            .filter(e -> orgExecIds.contains(e.getExecutionId()))
            .toList();
    }

    private Set<UUID> orgExecutionIds(Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        return executionRepository.findTop100ByOrganizationIdOrderByCreatedAtDesc(user.organizationId())
            .stream().map(WorkflowExecutionEntity::getId).collect(Collectors.toSet());
    }
}
