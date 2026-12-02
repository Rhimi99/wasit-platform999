import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOCALES, translate } from '../src/lib/i18n';

/**
 * WCDC-P1-F08 — the recovery desk's own words, and the shape of the screen.
 *
 * The screen is a control surface for a destructive action, so the copy and the
 * wiring are asserted, not just imported: every key exists in all four locales,
 * the warning and the explicit confirmation are in the page, and the request the
 * page sends carries no target address.
 */
const KEYS = [
  'wcdc.recovery.title',
  'wcdc.recovery.subtitle',
  'wcdc.recovery.warningTitle',
  'wcdc.recovery.warningBody',
  'wcdc.recovery.statusBlocked',
  'wcdc.recovery.statusClear',
  'wcdc.recovery.address',
  'wcdc.recovery.limit',
  'wcdc.recovery.store',
  'wcdc.recovery.permission',
  'wcdc.recovery.sessionNote',
  'wcdc.recovery.blockedTitle',
  'wcdc.recovery.blockedBody',
  'wcdc.recovery.noBlocks',
  'wcdc.recovery.reason',
  'wcdc.recovery.rule',
  'wcdc.recovery.expiresAt',
  'wcdc.recovery.confirmLabel',
  'wcdc.recovery.execute',
  'wcdc.recovery.preview',
  'wcdc.recovery.noPermission',
  'wcdc.recovery.resultLifted',
  'wcdc.recovery.resultPreview',
  'wcdc.recovery.resultNone',
  'wcdc.recovery.resultError',
  'wcdc.recovery.afterNote',
  'wcdc.recovery.attemptsTitle',
  'wcdc.recovery.attemptsBody',
  'wcdc.recovery.outcome.lifted',
  'wcdc.recovery.outcome.none',
  'wcdc.recovery.outcome.preview',
  'wcdc.recovery.outcome.rate_limited',
  'wcdc.recovery.outcome.forbidden',
  'wcdc.recovery.outcome.store_unavailable',
  'wcdc.recovery.outcome.failed',
  'wcdc.recovery.outcome.unknown',
  'admin.emergencyRecovery',
] as const;

const here = dirname(fileURLToPath(import.meta.url));
const pageSource = readFileSync(resolve(here, '../src/pages/AdminRecoveryPage.tsx'), 'utf8');
const appSource = readFileSync(resolve(here, '../src/App.tsx'), 'utf8');
const sidebarSource = readFileSync(resolve(here, '../src/components/layouts/AppSidebar.tsx'), 'utf8');

describe('WCDC-P1-F08 — recovery copy is translated', () => {
  it('has every key in every locale, with no raw-key fallback', () => {
    for (const { code } of LOCALES) {
      for (const key of KEYS) {
        const value = translate(code, key);
        expect(value, `${code} / ${key}`).toBeTruthy();
        expect(value, `${code} / ${key}`).not.toBe(key);
      }
    }
  });

  it('says something different in each language', () => {
    for (const key of KEYS) {
      const seen = new Set(LOCALES.map(({ code }) => translate(code, key)));
      expect(seen.size, key).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps the security meaning in Arabic and French', () => {
    expect(translate('ar', 'wcdc.recovery.warningBody')).toContain('رفع الحظر لا يعني');
    expect(translate('ar', 'wcdc.recovery.afterNote')).toContain('رفع الحظر لا يعني');
    expect(translate('fr', 'wcdc.recovery.warningBody')).toContain('ne signifie pas');
    expect(translate('fr', 'wcdc.recovery.afterNote')).toContain('ne signifie pas');
    expect(translate('en', 'wcdc.recovery.confirmLabel')).toContain('does not make the account or session safe');
  });
});

describe('WCDC-P1-F08 — the screen is wired to the approved path only', () => {
  it('never names a target address in the request it sends', () => {
    expect(pageSource).toContain('api.adminSecurityEmergencyUnblock()');
    expect(pageSource).toContain('api.adminSecurityRecoveryPreview()');
    // The page must not build a body or a query carrying an address.
    expect(pageSource).not.toMatch(/emergency-unblock\?[^'"]*ip=/i);
    expect(pageSource).not.toMatch(/body:\s*JSON\.stringify\(\s*\{[^}]*ip:/i);
  });

  it('shows a warning before the action and requires an explicit confirmation', () => {
    expect(pageSource).toContain('role="alert"');
    expect(pageSource).toContain('data-testid="recovery-warning"');
    expect(pageSource).toContain('data-testid="recovery-confirm"');
    expect(pageSource).toContain('disabled={!confirmed');
  });

  it('disables execution when the server says the caller cannot respond', () => {
    expect(pageSource).toContain('canRespond === false');
    expect(pageSource).toContain("t('wcdc.recovery.noPermission')");
  });

  it('renders the audit trail and the result without exposing tokens', () => {
    expect(pageSource).toContain('testId="recovery-attempts"');
    expect(pageSource).toContain('data-testid={`recovery-attempt-${attempt.id}`}');
    expect(pageSource).toContain('aria-live="polite"');
    expect(pageSource.toLowerCase()).not.toContain('tokenhash');
    expect(pageSource.toLowerCase()).not.toContain('sessiontoken');
  });

  it('is reachable inside the admin shell and, while blocked, without it', () => {
    expect(appSource).toContain('path="/admin/security/recovery"');
    expect(appSource).toContain('path="/security/recovery"');
    expect(sidebarSource).toContain("'/admin/security/recovery'");
  });
});
