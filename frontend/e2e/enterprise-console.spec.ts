import { test, expect, type Page } from '@playwright/test';

const API_BASE = process.env.APEX_API_BASE_URL || 'http://127.0.0.1:8080';

async function installMockControlPlane(page: Page, role: 'OWNER' | 'VIEWER' = 'OWNER') {
  const createdProjects: Array<Record<string, unknown>> = [
    {
      id: 'proj-001',
      organizationId: 'org-001',
      name: 'apex-core-platform',
      slug: 'apex-core-platform',
      description: 'Core Java 21 + Python LangGraph autonomous engineering platform',
      defaultBranch: 'main',
      monthlyBudgetUsd: 250,
      createdAt: new Date().toISOString(),
    },
  ];

  const baseExecution = {
    id: 'exec-001-abcdef12',
    workflowId: 'wf-001',
    projectId: 'proj-001',
    organizationId: 'org-001',
    userRequest: 'Implement JWT authentication guard and Flyway schema migration',
    currentStage: 'HUMAN_APPROVAL',
    status: 'AWAITING_APPROVAL',
    langgraphThreadId: 'thread-e2e-001',
    traceId: 'trace-e2e-001',
    budgetUsd: 2.5,
    spentUsd: 0.077,
    tokenBudget: 150000,
    tokensUsed: 24050,
    retryCount: 1,
    createdAt: new Date().toISOString(),
    startedAt: new Date().toISOString(),
  };

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();
    const envelope = (data: unknown) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data, error: null, traceId: 'trace-e2e-mock' }),
      });

    if (path.endsWith('/auth/register') || path.endsWith('/auth/login')) {
      return envelope({
        accessToken: 'mock-jwt-access-token',
        refreshToken: 'mock-jwt-refresh-token',
        organizationName: 'APEX Engineering',
        user: {
          userId: 'user-001',
          email: 'staff@apexai.dev',
          fullName: role === 'VIEWER' ? 'Read Only Viewer' : 'Staff Architect',
          organizationId: 'org-001',
          role,
        },
      });
    }
    if (path.endsWith('/projects') && method === 'POST') {
      const body = req.postDataJSON() as Record<string, unknown>;
      const created = {
        id: `proj-00${createdProjects.length + 1}`,
        organizationId: 'org-001',
        name: String(body.name || 'new-service'),
        slug: String(body.name || 'new-service').toLowerCase().replace(/\s+/g, '-'),
        description: body.description || '',
        defaultBranch: String(body.defaultBranch || 'main'),
        monthlyBudgetUsd: Number(body.monthlyBudgetUsd || 100),
        createdAt: new Date().toISOString(),
      };
      createdProjects.unshift(created);
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: created, error: null, traceId: 'trace-e2e-mock' }),
      });
    }
    if (path.endsWith('/projects')) return envelope(createdProjects);
    if (path.endsWith('/repositories')) {
      return envelope([
        {
          id: 'repo-001',
          projectId: 'proj-001',
          provider: 'GITHUB',
          owner: 'nischay237',
          name: 'apex-ai',
          fullName: 'nischay237/apex-ai',
          cloneUrl: 'https://github.com/nischay237/apex-ai.git',
          defaultBranch: 'main',
          accessScope: 'READ_WRITE',
          indexedChunkCount: 42,
          status: 'INDEXED',
        },
      ]);
    }
    if (path.endsWith('/workflows')) {
      return envelope([
        {
          id: 'wf-001',
          projectId: 'proj-001',
          name: 'Autonomous PR & Verification Pipeline',
          description: '14-stage LangGraph workflow with human approval',
          version: 1,
          definitionGraphJson: '{}',
          isActive: true,
        },
      ]);
    }
    if (path.endsWith('/stream')) {
      return route.fulfill({
        status: 200,
        contentType: 'text/event-stream',
        body: 'id: evt-1\nevent: STAGE_UPDATE\ndata: {"stage":"HUMAN_APPROVAL","status":"AWAITING_APPROVAL"}\n\n',
      });
    }
    if (/\/executions\/[^/]+$/.test(path)) {
      return envelope({
        execution: baseExecution,
        tasks: [{ id: 't1', title: 'Independent Code Review (APPROVED)', status: 'SUCCEEDED', agentCode: 'reviewer', latencyMs: 42 }],
        messages: [{ id: 'm1', senderAgentCode: 'reviewer', content: 'All deterministic gates passed.', createdAt: new Date().toISOString() }],
        toolCalls: [{ id: 'tc1', toolName: 'rag.search', status: 'SUCCEEDED', durationMs: 18 }],
      });
    }
    if (path.endsWith('/executions')) return envelope([baseExecution]);
    if (path.endsWith('/approvals')) {
      return envelope([
        {
          id: 'appr-001',
          executionId: baseExecution.id,
          actionType: 'CREATE_PR',
          riskLevel: 'MEDIUM',
          status: 'PENDING',
          summary: 'Approve PR on branch apex/feat-jwt-guard',
          createdAt: new Date().toISOString(),
        },
      ]);
    }
    if (path.endsWith('/evidence/summary') || path.endsWith('/evidence')) {
      return envelope({
        generatedAt: new Date().toISOString(),
        stateCounts: {
          PASSED: 4,
          FAILED: 0,
          NEEDS_REVIEW: 1,
          NOT_EXECUTED: 1,
          NOT_CONFIGURED: 0,
          UNAVAILABLE: 0,
        },
        liveChecks: [
          {
            id: 'ev-1',
            category: 'SECURITY',
            title: '278-Case Evaluation Engine 2.0 Gate',
            status: 'PASSED',
            summary: 'F1=1.00, FPR=0.00%, 0 hallucinated citations',
          },
        ],
      });
    }
    if (path.endsWith('/overview') || path.endsWith('/analytics/overview')) {
      return envelope({
        runningExecutions: 1,
        awaitingApprovalCount: 1,
        totalExecutions: 4,
        succeededExecutions: 3,
        failedExecutions: 0,
        blockingSecurityFindings: 0,
        openIncidents: 0,
        totalSpentUsd: 0.077,
        totalTokensUsed: 24050,
      });
    }
    if (path.endsWith('/analytics/costs')) {
      return envelope({
        totalSpentUsd: 0.077,
        tokensByAgent: { orchestrator: 4200, swe: 12000, reviewer: 7850 },
      });
    }
    if (path.endsWith('/health')) {
      return envelope({
        status: 'UP',
        controlPlane: 'UP',
        aiEngine: 'UP',
        database: 'UP',
      });
    }
    return envelope([]);
  });
}

test.describe('APEX AI Enterprise Console End-to-End Journeys', () => {
  test('01 — Auth screen renders dark-first workspace, validates invalid email, and toggles theme', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('/');
    await expect(page.getByText('APEX AI')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.getByRole('button', { name: /toggle color theme/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByRole('button', { name: /toggle color theme/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.getByLabel('Work Email').fill('not-an-email');
    await page.getByRole('button', { name: /bootstrap organization/i }).click();
    await expect(page.getByText(/valid work email/i)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('02 — Authenticated workspace: Projects Zod validation, Workflow Builder, Executions SSE, Evidence & Ctrl+K', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await installMockControlPlane(page, 'OWNER');

    await page.goto('/');
    await page.getByLabel('Work Email').fill('architect@apexai.dev');
    await page.getByRole('button', { name: /bootstrap organization/i }).click();

    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible({ timeout: 10_000 });

    // Projects page: test Zod form validation blocks 1-char name then creates valid project
    await page.getByRole('button', { name: 'Projects' }).click();
    await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();
    await page.getByRole('button', { name: /create project/i }).click();
    await page.getByLabel('Project Name').fill('x');
    await page.locator('[role="dialog"]').getByRole('button', { name: /create project/i }).click();
    await expect(page.getByText(/at least 2 characters/i)).toBeVisible();

    await page.getByLabel('Project Name').fill('billing-ledger-service');
    await page.locator('[role="dialog"]').getByRole('button', { name: /create project/i }).click();
    await expect(page.getByRole('heading', { name: 'billing-ledger-service' })).toBeVisible();

    // Command Palette (Ctrl+K) jumps to Workflow Builder (18 nodes)
    await page.keyboard.press('Control+k');
    await expect(page.getByPlaceholder(/jump to page/i)).toBeVisible();
    await page.getByPlaceholder(/jump to page/i).fill('Workflows');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Workflow Builder' })).toBeVisible();
    await expect(page.getByText('Node Library (18)')).toBeVisible();

    // Executions page loads execution timeline & live SSE stream
    await page.getByRole('button', { name: 'Executions' }).click();
    await expect(page.getByRole('heading', { name: 'Executions' })).toBeVisible();
    await expect(page.getByText('Independent Code Review (APPROVED)')).toBeVisible();

    // Evidence Center & sidebar collapse
    await page.getByRole('button', { name: 'Evidence Center' }).click();
    await expect(page.getByRole('heading', { name: 'Evidence Center' })).toBeVisible();
    await page.getByRole('button', { name: /collapse sidebar/i }).click();
    await expect(page.getByRole('button', { name: /expand sidebar/i })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('03 — RBAC VIEWER restriction hides destructive project & execution controls', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await installMockControlPlane(page, 'VIEWER');

    await page.goto('/');
    await page.getByLabel('Work Email').fill('viewer@apexai.dev');
    await page.getByRole('button', { name: /bootstrap organization/i }).click();
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible({ timeout: 10_000 });

    await page.getByRole('button', { name: 'Projects' }).click();
    await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();
    await expect(page.getByRole('button', { name: /create project/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /delete project/i })).toHaveCount(0);

    await page.getByRole('button', { name: 'Executions' }).click();
    await expect(page.getByRole('heading', { name: 'Executions' })).toBeVisible();
    await expect(page.getByRole('button', { name: /new execution/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /cancel execution/i })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('04 — Live Control Plane API integration smoke (when backend is active)', async ({ page, request }) => {
    const health = await request.get(`${API_BASE}/api/v1/health/ready`).catch(() => null);
    if (!health || !health.ok()) {
      test.skip(true, 'Live Control Plane API not running on APEX_API_BASE_URL');
    }
    await page.goto('/');
    await page.getByLabel('Work Email').fill(`e2e-${Date.now()}@apexai.dev`);
    await page.getByRole('button', { name: /bootstrap organization/i }).click();
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible({ timeout: 15_000 });
  });
});
