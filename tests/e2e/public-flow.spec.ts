import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext } from '@playwright/test';

test.describe('public talk flow', () => {
  let api: APIRequestContext;
  let slug: string;

  test.beforeAll(async ({ playwright }) => {
    api = await playwright.request.newContext({
      baseURL: 'http://localhost:4000',
      extraHTTPHeaders: { 'x-test-user-id': `e2e-${Date.now()}` },
    });
    const agent = await api.post('/api/v1/agents', {
      data: {
        name: 'Public E2E desk',
        config: {
          schemaVersion: 1,
          businessName: 'E2E Studio',
          systemPrompt: 'Be concise.',
          timezone: 'Asia/Kolkata',
          language: 'en',
          voicePreference: null,
          openingInfo: 'Mon-Sat 9am-6pm',
          contactInfo: 'e2e@example.test',
          faqs: [],
          bookingEnabled: true,
        },
      },
    });
    expect(agent.ok()).toBeTruthy();
    const agentId = (await agent.json()).data.id as string;
    const published = await api.post(`/api/v1/agents/${agentId}/publish`);
    expect(published.ok()).toBeTruthy();
    slug = (await published.json()).data.slug as string;
  });

  test.afterAll(async () => {
    await api.dispose();
  });

  test('requires consent and completes a typed public turn', async ({ page }) => {
    await page.goto(`/talk/${slug}`);
    await expect(page.getByRole('heading', { name: 'Public E2E desk' })).toBeVisible();
    await expect(page.getByText(/You are talking to an AI assistant/i)).toBeVisible();

    const accessibility = await new AxeBuilder({ page }).analyze();
    const blocking = accessibility.violations.filter(
      (violation) => violation.impact === 'serious' || violation.impact === 'critical',
    );
    expect(blocking.map((violation) => violation.id)).toEqual([]);

    const start = page.getByRole('button', { name: 'Start conversation' });
    await expect(start).toBeDisabled();
    await page.getByRole('checkbox').check();
    await expect(start).toBeEnabled();
    await start.click();

    await page.getByLabel('Type a message').fill('hello e2e');
    await page.getByRole('button', { name: 'Send' }).click();

    await expect(page.getByText('mock reply', { exact: false })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('hello e2e', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'End conversation' }).click();
  });

  test('records with the fake microphone and returns a transcribed reply', async ({ page }) => {
    await page.goto(`/talk/${slug}`);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Start conversation' }).click();

    await page.getByRole('button', { name: 'Record a question' }).click();
    await expect(page.getByText('Recording', { exact: true })).toBeVisible();
    await page.waitForTimeout(1_500);
    await page.getByRole('button', { name: 'Stop and send' }).click();

    await expect(page.getByText('What are your opening hours?')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('mock reply', { exact: false })).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'End conversation' }).click();
  });
  test('shows an unavailable state for an unknown slug', async ({ page }) => {
    await page.goto('/talk/unknown-slug-000000000000');
    await expect(page.getByText('This link is not available')).toBeVisible();
  });
});
