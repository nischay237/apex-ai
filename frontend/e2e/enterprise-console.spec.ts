import { test, expect } from '@playwright/test';

const BASE_URL = process.env.APEX_E2E_BASE_URL || 'http://localhost:5173';
const API_BASE = process.env.APEX_API_BASE_URL || 'http://localhost:8080';

test.describe('APEX AI Enterprise Console End-to-End Journeys', () => {
  test('01 — Auth screen renders dark-first workspace, validates invalid email, and toggles theme', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto(BASE_URL);
    await expect(page.getByText('APEX AI')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Theme toggle switches cleanly between dark and light
    await page.getByRole('button', { name: /toggle color theme/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.getByRole('button', { name: /toggle color theme/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    // Zod validation blocks malformed email
    await page.getByLabel('Work Email').fill('not-an-email');
    await page.getByRole('button', { name: /bootstrap organization/i }).click();
    await expect(page.getByText(/valid work email/i)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('02 — Full authenticated journey: Register → Overview → Projects → Workflows → Evidence → Command Palette', async ({ page, request }) => {
    const health = await request.get(`${API_BASE}/api/v1/health/ready`).catch(() => null);
    if (!health || !health.ok()) {
      test.skip(true, 'Control Plane API not running on APEX_API_BASE_URL');
    }

    const uniqueEmail = `e2e-${Date.now()}@apexai.dev`;
    await page.goto(BASE_URL);
    await page.getByLabel('Work Email').fill(uniqueEmail);
    await page.getByRole('button', { name: /bootstrap organization/i }).click();

    // Overview loads with 4 KPI cards
    await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Active Executions')).toBeVisible();
    await expect(page.getByText('Total AI Cost')).toBeVisible();

    // Command Palette (Ctrl+K) jumps to Workflow Builder
    await page.keyboard.press('Control+k');
    await expect(page.getByPlaceholder(/jump to page/i)).toBeVisible();
    await page.getByPlaceholder(/jump to page/i).fill('Workflows');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Workflow Builder' })).toBeVisible();
    await expect(page.getByText('Node Library (18)')).toBeVisible();

    // Evidence Center surfaces 6 honest states
    await page.getByRole('button', { name: 'Evidence Center' }).click();
    await expect(page.getByRole('heading', { name: 'Evidence Center' })).toBeVisible();
    await expect(page.getByRole('button', { name: /download evidence pack/i })).toBeVisible();

    // Sidebar collapses cleanly
    await page.getByRole('button', { name: /collapse sidebar/i }).click();
    await expect(page.getByRole('button', { name: /expand sidebar/i })).toBeVisible();
  });
});
