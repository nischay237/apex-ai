package com.apexai.platform.web;

import com.apexai.platform.common.ApiExceptions;
import com.apexai.platform.common.ApiResponse;
import com.apexai.platform.common.PageResponse;
import com.apexai.platform.config.CurrentUser;
import com.apexai.platform.config.JwtService;
import com.apexai.platform.domain.entity.WorkflowExecutionEntity;
import com.apexai.platform.domain.repo.EvaluationResultRepository;
import com.apexai.platform.domain.repo.SecurityFindingRepository;
import com.apexai.platform.domain.repo.TestExecutionRepository;
import com.apexai.platform.domain.repo.WorkflowExecutionRepository;
import com.apexai.platform.dto.PlatformDtos.EvaluationResultDto;
import com.apexai.platform.dto.PlatformDtos.SecurityFindingDto;
import com.apexai.platform.dto.PlatformDtos.TestExecutionDto;
import com.apexai.platform.mapper.PlatformDtoMapper;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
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
    private final PlatformDtoMapper mapper;

    public VerificationController(
        TestExecutionRepository testRepository,
        SecurityFindingRepository securityRepository,
        EvaluationResultRepository evaluationRepository,
        WorkflowExecutionRepository executionRepository,
        JwtService jwtService,
        PlatformDtoMapper mapper
    ) {
        this.testRepository = testRepository;
        this.securityRepository = securityRepository;
        this.evaluationRepository = evaluationRepository;
        this.executionRepository = executionRepository;
        this.jwtService = jwtService;
        this.mapper = mapper;
    }

    @GetMapping("/tests")
    @Transactional(readOnly = true)
    public ApiResponse<PageResponse<TestExecutionDto>> listTests(
        @RequestParam(required = false) UUID executionId,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "50") int size,
        Authentication auth
    ) {
        Set<UUID> orgExecIds = orgExecutionIds(auth);
        List<TestExecutionDto> items;
        if (executionId != null) {
            if (!orgExecIds.contains(executionId)) {
                throw new ApiExceptions.NotFoundException("Execution not found");
            }
            items = testRepository.findByExecutionIdOrderByCreatedAtDesc(executionId)
                .stream().map(mapper::toDto).toList();
        } else {
            items = testRepository.findByExecutionIdInOrderByCreatedAtDesc(orgExecIds)
                .stream().map(mapper::toDto).toList();
        }
        return ApiResponse.ok(PageResponse.ofList(items, page, size));
    }

    @GetMapping("/security/findings")
    @Transactional(readOnly = true)
    public ApiResponse<PageResponse<SecurityFindingDto>> listFindings(
        @RequestParam(required = false) UUID executionId,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "50") int size,
        Authentication auth
    ) {
        Set<UUID> orgExecIds = orgExecutionIds(auth);
        List<SecurityFindingDto> items;
        if (executionId != null) {
            if (!orgExecIds.contains(executionId)) {
                throw new ApiExceptions.NotFoundException("Execution not found");
            }
            items = securityRepository.findByExecutionIdOrderByCreatedAtDesc(executionId)
                .stream().map(mapper::toDto).toList();
        } else {
            items = securityRepository.findByExecutionIdInOrderByCreatedAtDesc(orgExecIds)
                .stream().map(mapper::toDto).toList();
        }
        return ApiResponse.ok(PageResponse.ofList(items, page, size));
    }

    @GetMapping("/evaluations")
    @Transactional(readOnly = true)
    public ApiResponse<PageResponse<EvaluationResultDto>> listEvaluations(
        @RequestParam(required = false) UUID executionId,
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "50") int size,
        Authentication auth
    ) {
        Set<UUID> orgExecIds = orgExecutionIds(auth);
        List<EvaluationResultDto> items;
        if (executionId != null) {
            if (!orgExecIds.contains(executionId)) {
                throw new ApiExceptions.NotFoundException("Execution not found");
            }
            items = evaluationRepository.findByExecutionIdOrderByCreatedAtDesc(executionId)
                .stream().map(mapper::toDto).toList();
        } else {
            items = evaluationRepository.findByExecutionIdInOrderByCreatedAtDesc(orgExecIds)
                .stream().map(mapper::toDto).toList();
        }
        return ApiResponse.ok(PageResponse.ofList(items, page, size));
    }

    private Set<UUID> orgExecutionIds(Authentication auth) {
        CurrentUser user = jwtService.extractCurrentUser(auth);
        return executionRepository.findTop100ByOrganizationIdOrderByCreatedAtDesc(user.organizationId())
            .stream().map(WorkflowExecutionEntity::getId).collect(Collectors.toSet());
    }
}
