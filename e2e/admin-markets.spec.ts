import { test, expect, storageFor } from './helpers';

/**
 * Admin market desk — browser-driven coverage of the central market control.
 *
 * Deliberately non-mutating: the suite never opens a market (that is a legal
 * decision, not a test side effect). It proves the desk renders real server
 * state, that ADMIN is read-only, and that an opening attempt on a market whose
 * readiness is incomplete is refused with the server's reason.
 */

test.describe('admin market desk', () => {
  test.use({ storageState: storageFor('admin2') });

  test('renders every configured market with its mode and readiness', async ({ page }) => {
    await page.goto('/admin/markets');
    await expect(page.getByRole('heading', { name: /مركز الأسواق|Market desk|Centre des marchés/ })).toBeVisible();

    const rows = page.locator('[data-testid^="market-row-"]');
    await expect(rows.first()).toBeVisible();
    expect(await rows.count()).toBeGreaterThan(1);

    // Tunisia is the reference market; the desk must show its mode and readiness.
    await expect(page.getByTestId('market-row-TN')).toBeVisible();
    await expect(page.getByTestId('market-mode-TN')).toBeVisible();
    await expect(page.getByTestId('market-ready-TN')).toBeVisible();
  });

  test('offers the mode switch to SUPER_ADMIN', async ({ page }) => {
    await page.goto('/admin/markets');
    await expect(page.getByTestId('market-row-TN')).toBeVisible();
    await expect(page.getByTestId('market-submit-TN')).toBeVisible();
    await expect(page.getByTestId('markets-superadmin-note')).toHaveCount(0);
  });

  test('refuses an opening attempt on a market whose readiness is incomplete', async ({ page }) => {
    await page.goto('/admin/markets');
    const notReady = page
      .locator('[data-testid^="market-ready-"]')
      .filter({ hasText: /غير جاهز|Not ready|Non prêt/ })
      .first();
    if ((await notReady.count()) === 0) test.skip(true, 'every market reports ready — nothing to refuse');
    await expect(notReady).toBeVisible();

    const code = (await notReady.getAttribute('data-testid'))!.replace('market-ready-', '');
    await page.getByTestId(`market-target-${code}`).selectOption('trade');
    await page.getByTestId(`market-reason-${code}`).fill('Opening after a readiness review — the server must refuse this while checks fail.');
    await page.getByTestId(`market-confirm-${code}`).check();
    await page.getByTestId(`market-submit-${code}`).click();

    // The server's own refusal reason must reach the operator.
    await expect(page.getByTestId(`market-error-${code}`)).toBeVisible();
    await expect(page.getByTestId(`market-error-${code}`)).toContainText(/cannot be opened|Missing/i);

    // Refused means unchanged: the badge must still read browse.
    await expect(page.getByTestId(`market-mode-${code}`)).toContainText(/تصفح|Browse|Navigation/);
  });

  test('rejects a reason shorter than the server minimum before sending', async ({ page }) => {
    await page.goto('/admin/markets');
    await expect(page.getByTestId('market-row-TN')).toBeVisible();
    await page.getByTestId('market-reason-TN').fill('short');
    await page.getByTestId('market-confirm-TN').check();
    await page.getByTestId('market-submit-TN').click();
    await expect(page.getByTestId('market-error-TN')).toContainText(/20|قصير|too short|trop court/i);
  });
});

test.describe('admin market desk — ADMIN is read-only', () => {
  test.use({ storageState: storageFor('admin') });

  test('shows the list but no mode switch', async ({ page }) => {
    await page.goto('/admin/markets');
    await expect(page.locator('[data-testid^="market-row-"]').first()).toBeVisible();
    await expect(page.getByTestId('markets-superadmin-note')).toBeVisible();
    await expect(page.getByTestId('market-submit-TN')).toHaveCount(0);
  });
});
