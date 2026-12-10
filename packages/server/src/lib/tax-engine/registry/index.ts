import { ae } from './rules/ae.js';
import { ca } from './rules/ca.js';
import { ci } from './rules/ci.js';
import { cn } from './rules/cn.js';
import { de } from './rules/de.js';
import { dz } from './rules/dz.js';
import { eg } from './rules/eg.js';
import { es } from './rules/es.js';
import { fr } from './rules/fr.js';
import { gb } from './rules/gb.js';
import { it } from './rules/it.js';
import { ma } from './rules/ma.js';
import { sa } from './rules/sa.js';
import { sn } from './rules/sn.js';
import { tn } from './rules/tn.js';
import { tr } from './rules/tr.js';
import { us } from './rules/us.js';
import type { CountryTaxProfile, TaxRule } from '../types.js';

/** The 17 markets covered by the study, in the order the brief lists them. */
export const COUNTRY_CODES = [
  'TN',
  'FR',
  'DE',
  'IT',
  'ES',
  'GB',
  'US',
  'CA',
  'AE',
  'SA',
  'MA',
  'DZ',
  'EG',
  'TR',
  'CN',
  'SN',
  'CI',
] as const;

export type CountryCode = (typeof COUNTRY_CODES)[number];

const PROFILES: Record<string, CountryTaxProfile> = {
  TN: tn,
  FR: fr,
  DE: de,
  IT: it,
  ES: es,
  GB: gb,
  US: us,
  CA: ca,
  AE: ae,
  SA: sa,
  MA: ma,
  DZ: dz,
  EG: eg,
  TR: tr,
  CN: cn,
  SN: sn,
  CI: ci,
};

export function getCountryProfile(countryCode: string): CountryTaxProfile | null {
  return PROFILES[countryCode.toUpperCase()] ?? null;
}

export function listCountryProfiles(): CountryTaxProfile[] {
  return COUNTRY_CODES.map((code) => PROFILES[code]);
}

export function listRules(): TaxRule[] {
  return listCountryProfiles().flatMap((p) => p.rules);
}

/** Rules that a market's study flags as unverified — the verification worklist. */
export function unverifiedRules(): TaxRule[] {
  return listRules().filter((r) => r.status === 'NEEDS_VERIFICATION' || r.status === 'DRAFT');
}
