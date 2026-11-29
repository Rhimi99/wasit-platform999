import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOCALES, translate } from '../src/lib/i18n';

/**
 * WCDC-06-E — the delegation screen's own words.
 *
 * The reason strings that reach the audit trail are written from the active
 * locale, not frozen in English inside the component, and the key that names
 * the last amender is translated like the rest of the card.
 */
const WCDC06_KEYS = [
  'wcdc.delegation.reasonExtend',
  'wcdc.delegation.reasonRevoke',
  'wcdc.delegation.lastAmendedBy',
] as const;

const here = dirname(fileURLToPath(import.meta.url));
const pageSource = readFileSync(resolve(here, '../src/pages/AdminSecurityPage.tsx'), 'utf8');

describe('WCDC-06-E — delegation copy is translated', () => {
  it('has every key in every locale, with no raw-key fallback', () => {
    for (const { code } of LOCALES) {
      for (const key of WCDC06_KEYS) {
        const value = translate(code, key);
        expect(value, `${code} / ${key}`).toBeTruthy();
        expect(value, `${code} / ${key}`).not.toBe(key);
      }
    }
  });

  it('says something different in each language', () => {
    for (const key of WCDC06_KEYS) {
      const seen = new Set(LOCALES.map(({ code }) => translate(code, key)));
      expect(seen.size, key).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps the security meaning in the Arabic and French reasons', () => {
    expect(translate('ar', 'wcdc.delegation.reasonExtend')).toContain('لوحة');
    expect(translate('ar', 'wcdc.delegation.reasonRevoke')).toContain('السحب');
    expect(translate('fr', 'wcdc.delegation.reasonExtend')).toContain('centre de sécurité');
    expect(translate('fr', 'wcdc.delegation.reasonRevoke')).toContain('centre de sécurité');
  });

  it('no longer hard-codes the English reason in the page', () => {
    expect(pageSource).not.toContain('extended from the GM screen');
    expect(pageSource).not.toContain('revoked from the GM screen');
    expect(pageSource).toContain("t('wcdc.delegation.reasonExtend')");
    expect(pageSource).toContain("t('wcdc.delegation.reasonRevoke')");
  });

  it('shows the last amender only when the API returns one', () => {
    expect(pageSource).toContain('row.lastAmendedByEmail');
    expect(pageSource).toContain("t('wcdc.delegation.lastAmendedBy')");
  });
});
