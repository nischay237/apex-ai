package com.apexai.platform.service;

import com.apexai.platform.common.CryptoService;
import com.apexai.platform.domain.entity.AgentConfigurationEntity;
import com.apexai.platform.domain.entity.AgentEntity;
import com.apexai.platform.domain.entity.ProjectEntity;
import com.apexai.platform.domain.entity.WorkflowEntity;
import com.apexai.platform.domain.repo.AgentConfigurationRepository;
import com.apexai.platform.domain.repo.AgentRepository;
import com.apexai.platform.domain.repo.WorkflowRepository;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

/**
 * Seeds the 7 core APEX AI specialist departments and default 14-stage Autonomous SWE workflow
 * for newly created organizations and projects.
 */
@Service
public class BootstrapService {

    private final AgentRepository agentRepository;
    private final AgentConfigurationRepository configRepository;
    private final WorkflowRepository workflowRepository;
    private final CryptoService cryptoService;

    public BootstrapService(
        AgentRepository agentRepository,
        AgentConfigurationRepository configRepository,
        WorkflowRepository workflowRepository,
        CryptoService cryptoService
    ) {
        this.agentRepository = agentRepository;
        this.configRepository = configRepository;
        this.workflowRepository = workflowRepository;
        this.cryptoService = cryptoService;
    }

    public void seedDefaultAgents(UUID organizationId, UUID creatorId) {
        List<AgentSpec> specs = List.of(
            new AgentSpec("orchestrator", "Central Orchestrator Agent", "ORCHESTRATION",
                "Decomposes engineering requests, constructs DAG execution plans, enforces budgets, and coordinates handoffs.",
                "[\"rag.search\",\"workflow.plan\",\"task.delegate\"]",
                "You are the APEX AI Central Orchestrator. Convert requirements into deterministic DAG tasks, enforce execution budgets, and coordinate specialist agents."),
            new AgentSpec("swe", "Software Engineering Agent", "ENGINEERING",
                "Inspects repositories, plans implementations, generates clean code in isolated workspaces, and opens approval-gated PRs.",
                "[\"rag.search\",\"workspace.read_file\",\"workspace.write_file\",\"workspace.git_diff\",\"github.create_pr\"]",
                "You are the APEX AI Software Engineering Agent. Produce modular, secure, testable production code strictly inside the assigned isolated workspace."),
            new AgentSpec("qa", "QA & Testing Agent", "QUALITY_ASSURANCE",
                "Generates unit & integration tests, runs them in isolated Docker sandboxes, diagnoses failures, and tracks coverage.",
                "[\"workspace.read_file\",\"workspace.write_test_file\",\"sandbox.run_tests\",\"sandbox.read_coverage\"]",
                "You are the APEX AI QA & Testing Agent. Write thorough JUnit/Pytest suites, analyze real sandbox failures, and propose minimal root-cause fixes."),
            new AgentSpec("security", "Security Agent", "SECURITY",
                "Executes Semgrep, Bandit, Gitleaks, and Trivy/OSV scanners, enforces least-privilege tool policies, and flags prompt injection.",
                "[\"workspace.read_file\",\"scanner.semgrep\",\"scanner.bandit\",\"scanner.gitleaks\",\"scanner.trivy\"]",
                "You are the APEX AI Security Agent. Never rely on LLM judgment alone; verify every codebase change with deterministic scanners and block critical risks."),
            new AgentSpec("devops", "DevOps Agent", "DEVOPS",
                "Builds Docker images, validates manifests, executes approval-gated staging deployments, verifies health, and runs rollbacks.",
                "[\"workspace.read_file\",\"sandbox.docker_build\",\"deploy.validate_config\",\"deploy.staging\",\"deploy.rollback\"]",
                "You are the APEX AI DevOps Agent. Validate container and deployment configurations, verify /actuator/health probes, and never deploy without explicit approval."),
            new AgentSpec("sre", "SRE Agent", "SRE",
                "Monitors health signals, correlates incidents with recent deployments, retrieves runbooks, and proposes authorized recoveries.",
                "[\"telemetry.query_logs\",\"telemetry.query_metrics\",\"rag.search_runbooks\",\"recovery.execute\"]",
                "You are the APEX AI SRE Agent. Correlate latency/error anomalies with recent commits and deployments, cite verified runbooks, and execute recovery only after approval."),
            new AgentSpec("evaluation", "Evaluation Agent", "EVALUATION",
                "Evaluates agent decisions, verifies code correctness via deterministic checks & DeepEval, and tracks cost/latency regressions.",
                "[\"workspace.read_file\",\"eval.run_deterministic\",\"eval.run_deepeval\",\"eval.compare_baseline\"]",
                "You are the APEX AI Evaluation Agent. Measure real objective completion, test pass ratios, security posture, latency, and cost against baselines.")
        );

        for (AgentSpec spec : specs) {
            if (agentRepository.findByOrganizationIdAndCode(organizationId, spec.code()).isPresent()) {
                continue;
            }
            AgentEntity agent = new AgentEntity();
            agent.setOrganizationId(organizationId);
            agent.setCode(spec.code());
            agent.setName(spec.name());
            agent.setDepartment(spec.department());
            agent.setDescription(spec.description());
            agentRepository.save(agent);

            AgentConfigurationEntity cfg = new AgentConfigurationEntity();
            cfg.setAgentId(agent.getId());
            cfg.setVersion(1);
            cfg.setModelProvider("openai");
            cfg.setModelName("gpt-4.1");
            cfg.setTemperature(0.1);
            cfg.setMaxTokens(4096);
            cfg.setMaxToolCalls(25);
            cfg.setMaxIterations(12);
            cfg.setTimeoutSeconds(180);
            cfg.setSystemPrompt(spec.systemPrompt());
            cfg.setPromptHash(cryptoService.sha256Hex(spec.systemPrompt()));
            cfg.setAllowedToolsJson(spec.allowedToolsJson());
            cfg.setActive(true);
            cfg.setCreatedBy(creatorId);
            configRepository.save(cfg);
        }
    }

    public WorkflowEntity seedDefaultWorkflow(ProjectEntity project, UUID creatorId) {
        WorkflowEntity wf = new WorkflowEntity();
        wf.setOrganizationId(project.getOrganizationId());
        wf.setProjectId(project.getId());
        wf.setName("Autonomous Full-Lifecycle SWE Pipeline");
        wf.setDescription("14-stage end-to-end engineering, sandbox testing, security scanning, evaluation, human approval, PR, staging deploy, and SRE monitoring.");
        wf.setTriggerType("MANUAL");
        wf.setCreatedBy(creatorId);
        wf.setDefinitionGraphJson(DEFAULT_WORKFLOW_GRAPH_JSON);
        return workflowRepository.save(wf);
    }

    private record AgentSpec(
        String code, String name, String department, String description, String allowedToolsJson, String systemPrompt
    ) {}

    public static final String DEFAULT_WORKFLOW_GRAPH_JSON = """
        {
          "nodes": [
            {"id":"n1","type":"stage","position":{"x":40,"y":60},"data":{"stage":"REQUIREMENT_ANALYSIS","agent":"orchestrator","label":"Requirement Analysis"}},
            {"id":"n2","type":"stage","position":{"x":280,"y":60},"data":{"stage":"ORCHESTRATOR_PLANNING","agent":"orchestrator","label":"Orchestrator Planning"}},
            {"id":"n3","type":"stage","position":{"x":520,"y":60},"data":{"stage":"REPOSITORY_ANALYSIS","agent":"swe","label":"Repository Analysis (RAG)"}},
            {"id":"n4","type":"stage","position":{"x":760,"y":60},"data":{"stage":"IMPLEMENTATION_PLAN","agent":"swe","label":"Implementation Plan"}},
            {"id":"n5","type":"stage","position":{"x":40,"y":210},"data":{"stage":"CODE_GENERATION","agent":"swe","label":"Isolated Code Generation"}},
            {"id":"n6","type":"stage","position":{"x":280,"y":210},"data":{"stage":"UNIT_AND_INTEGRATION_TESTS","agent":"qa","label":"Docker Sandbox Tests"}},
            {"id":"n7","type":"stage","position":{"x":520,"y":210},"data":{"stage":"SECURITY_SCANNING","agent":"security","label":"SAST + Secrets + CVE Scan"}},
            {"id":"n8","type":"stage","position":{"x":760,"y":210},"data":{"stage":"QUALITY_EVALUATION","agent":"evaluation","label":"Quality & Eval Gate"}},
            {"id":"n9","type":"gate","position":{"x":40,"y":360},"data":{"stage":"HUMAN_APPROVAL","agent":"human","label":"Human Approval Gate"}},
            {"id":"n10","type":"stage","position":{"x":280,"y":360},"data":{"stage":"GITHUB_PULL_REQUEST","agent":"swe","label":"GitHub Pull Request"}},
            {"id":"n11","type":"stage","position":{"x":520,"y":360},"data":{"stage":"STAGING_DEPLOYMENT","agent":"devops","label":"Staging Deployment"}},
            {"id":"n12","type":"stage","position":{"x":760,"y":360},"data":{"stage":"HEALTH_MONITORING","agent":"sre","label":"Health & SRE Recovery"}}
          ],
          "edges": [
            {"id":"e1-2","source":"n1","target":"n2"},
            {"id":"e2-3","source":"n2","target":"n3"},
            {"id":"e3-4","source":"n3","target":"n4"},
            {"id":"e4-5","source":"n4","target":"n5"},
            {"id":"e5-6","source":"n5","target":"n6"},
            {"id":"e6-5","source":"n6","target":"n5","label":"Auto-Fix Loop"},
            {"id":"e6-7","source":"n6","target":"n7"},
            {"id":"e7-8","source":"n7","target":"n8"},
            {"id":"e8-9","source":"n8","target":"n9"},
            {"id":"e9-10","source":"n9","target":"n10","label":"Approved"},
            {"id":"e10-11","source":"n10","target":"n11"},
            {"id":"e11-12","source":"n11","target":"n12"}
          ]
        }
        """;
}
