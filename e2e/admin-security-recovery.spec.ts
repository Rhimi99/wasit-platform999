import { test, expect, storageFor } from './helpers';

/**
 * WCDC-P1-F08 — the emergency recovery desk, driven from the browser.
 *
 * The suite never lifts a real block: an address block is a live security
 * control, and the instruction for this phase is explicit that no real recovery
 * runs against a real account or address. What is proved here is that the screen
 * is reachable, that it reads the real backend state, that the destructive button
 * stays disabled until the operator confirms, and that the preview path answers
 * without changing the block list.
 */

test.describe('Emergency recovery desk (GM)', () => {
  test.use({ storageState: storageFor('admin') });

  test('the sidebar opens the desk and it renders live recovery state', async ({ page }) => {
    // Baseline read from the API the screen uses, before any navigation.
    const baseline = await (await page.request.get('/api/admin/security/recovery')).json();
    expect(baseline.success).toBe(true);

    await page.goto('/admin');
    await page.locator('aside nav a[href="/admin/security/recovery"]').click();
    await expect(page).toHaveURL(/\/admin\/security\/recovery/);

    await expect(page.getByTestId('recovery-status')).toBeVisible();
    // The address and the limit come from the server, not from the bundle.
    if (baseline.data.currentAddress) {
      await expect(page.getByTestId('recovery-address')).toHaveText(baseline.data.currentAddress);
    }
    await expect(page.getByTestId('recovery-limit')).toContainText(String(baseline.data.limit.max));
    await expect(page.getByTestId('recovery-permission')).toContainText('SECURITY_RESPOND');

    // The warning is announced before anything can be executed.
    const warning = page.getByTestId('recovery-warning');
    await expect(warning).toBeVisible();
    await expect(warning).toHaveAttribute('role', 'alert');
  });

  test('the destructive button stays disabled until the operator confirms', async ({ page }) => {
    await page.goto('/admin/security/recovery');
    const execute = page.getByTestId('recovery-execute-btn');
    await expect(execute).toBeVisible();
    await expect(execute).toBeDisabled();

    // Confirming enables it — the click is deliberately never made, because
    // lifting the block on the e2e host would be a real recovery.
    await page.getByTestId('recovery-confirm').check();
    await expect(execute).toBeEnabled();

    await page.getByTestId('recovery-confirm').uncheck();
    await expect(execute).toBeDisabled();
  });

  test('the preview answers through the approved path and lifts nothing', async ({ page }) => {
    await page.goto('/admin/security/recovery');

    const before = await (await page.request.get('/api/admin/security/blocks?activeOnly=true')).json();
    const beforeCount = before.data.items.length;

    const [res] = await Promise.all([
      page.waitForResponse(
        (r) => r.url().includes('/api/admin/security/emergency-unblock?preview=true') && r.request().method() === 'POST',
      ),
      page.getByTestId('recovery-preview-btn').click(),
    ]);
    expect(res.status()).toBe(200);

    const preview = await res.json();
    expect(preview.data.preview).toBe(true);
    expect(Array.isArray(preview.data.active)).toBe(true);

    await expect(page.getByTestId('recovery-result')).toBeVisible();

    // Nothing was lifted: the active block list is unchanged.
    const after = await (await page.request.get('/api/admin/security/blocks?activeOnly=true')).json();
    expect(after.data.items.length).toBe(beforeCount);
  });

  test('the copy is translated and the page carries no session material', async ({ page }) => {
    await page.goto('/admin/security/recovery');
    const body = await page.locator('body').innerText();
    // No raw translation key leaked into the UI.
    expect(body).not.toContain('wcdc.recovery.');
    // No token or cookie name is rendered anywhere on the screen.
    expect(body.toLowerCase()).not.toContain('wasit_session');
    expect(body.toLowerCase()).not.toContain('tokenhash');

    await page.locator('select[aria-label="Language"]').first().selectOption('fr');
    await expect(page.getByTestId('recovery-warning')).toContainText('Avertissement');
  });
});

test.describe('Emergency recovery desk (ADMIN without SECURITY_RESPOND)', () => {
  test.use({ storageState: storageFor('admin2') });

  test('an ADMIN without delegation cannot read the recovery state', async ({ page }) => {
    const res = await page.request.get('/api/admin/security/recovery');
    expect([401, 403]).toContain(res.status());

    await page.goto('/admin/security/recovery');
    // The refusal is shown, not hidden, and no live state is rendered for an
    // account the server refuses.
    await expect(page.getByTestId('recovery-forbidden')).toBeVisible();
    await expect(page.getByTestId('recovery-address')).toHaveText('—');
    await expect(page.getByTestId('recovery-limit')).toHaveText('—');
    await expect(page.getByTestId('recovery-no-blocks')).toBeVisible();
  });
});
