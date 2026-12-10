/**
 * Global market activation — configuration only, demo environments only.
 *
 * The base seed ships Tunisia as the single operating market plus France as an
 * inactive candidate, which is why a fresh install looks "Tunisia only". This
 * script activates a catalogue of markets so country / currency / language can
 * be exercised end to end. It writes *configuration*, never commercial fiction:
 *
 *  - No supplier, company or product is invented for a foreign market. Only
 *    Tunisia holds demo catalogue; every other market reports zero products.
 *  - No tax rate is invented. Each market is marked `taxStatus: DECISION_REQUIRED`
 *    and `tax_jurisdictions` stays empty until an Admin configures a real rate.
 *  - Commission is not touched: the global 4% BASE policy in the Policy Engine
 *    keeps applying to every market. `policy_config.market` carries no rate.
 *  - `mode: browse` means "selectable and browsable". Only Tunisia is `trade`,
 *    and payments/settlement stay demo-only regardless.
 *
 * Usage: npx tsx src/scripts/seed-global-markets.ts
 */
import { eq, isNull } from 'drizzle-orm';
import { db, closeDb } from '../db/client';
import { countries, currencies, languages, regions } from '../db/schema/geo';
import { products } from '../db/schema/products';
import { newId } from '../lib/ids';

type MarketMode = 'trade' | 'browse';

interface MarketDefinition {
  code: string;
  iso3: string;
  name: string;
  nameAr: string;
  nameFr: string;
  phonePrefix: string;
  currencyCode: string;
  defaultLanguage: string;
  mode: MarketMode;
  capital: string;
  regionCode: string;
}

/** Tunisia stays the demo market; the rest are browsable configuration. */
const MARKETS: MarketDefinition[] = [
  { code: 'TN', iso3: 'TUN', name: 'Tunisia', nameAr: 'تونس', nameFr: 'Tunisie', phonePrefix: '+216', currencyCode: 'TND', defaultLanguage: 'ar', mode: 'trade', capital: 'Tunis', regionCode: 'TUN' },
  { code: 'FR', iso3: 'FRA', name: 'France', nameAr: 'فرنسا', nameFr: 'France', phonePrefix: '+33', currencyCode: 'EUR', defaultLanguage: 'fr', mode: 'browse', capital: 'Île-de-France', regionCode: 'IDF' },
  { code: 'DE', iso3: 'DEU', name: 'Germany', nameAr: 'ألمانيا', nameFr: 'Allemagne', phonePrefix: '+49', currencyCode: 'EUR', defaultLanguage: 'en', mode: 'browse', capital: 'Berlin', regionCode: 'BER' },
  { code: 'IT', iso3: 'ITA', name: 'Italy', nameAr: 'إيطاليا', nameFr: 'Italie', phonePrefix: '+39', currencyCode: 'EUR', defaultLanguage: 'en', mode: 'browse', capital: 'Lazio', regionCode: 'LAZ' },
  { code: 'ES', iso3: 'ESP', name: 'Spain', nameAr: 'إسبانيا', nameFr: 'Espagne', phonePrefix: '+34', currencyCode: 'EUR', defaultLanguage: 'en', mode: 'browse', capital: 'Madrid', regionCode: 'MAD' },
  { code: 'GB', iso3: 'GBR', name: 'United Kingdom', nameAr: 'المملكة المتحدة', nameFr: 'Royaume-Uni', phonePrefix: '+44', currencyCode: 'GBP', defaultLanguage: 'en', mode: 'browse', capital: 'Greater London', regionCode: 'LND' },
  { code: 'US', iso3: 'USA', name: 'United States', nameAr: 'الولايات المتحدة', nameFr: 'États-Unis', phonePrefix: '+1', currencyCode: 'USD', defaultLanguage: 'en', mode: 'browse', capital: 'New York', regionCode: 'NY' },
  { code: 'CA', iso3: 'CAN', name: 'Canada', nameAr: 'كندا', nameFr: 'Canada', phonePrefix: '+1', currencyCode: 'CAD', defaultLanguage: 'en', mode: 'browse', capital: 'Ontario', regionCode: 'ON' },
  { code: 'AE', iso3: 'ARE', name: 'United Arab Emirates', nameAr: 'الإمارات العربية المتحدة', nameFr: 'Émirats arabes unis', phonePrefix: '+971', currencyCode: 'AED', defaultLanguage: 'ar', mode: 'browse', capital: 'Dubai', regionCode: 'DXB' },
  { code: 'SA', iso3: 'SAU', name: 'Saudi Arabia', nameAr: 'السعودية', nameFr: 'Arabie saoudite', phonePrefix: '+966', currencyCode: 'SAR', defaultLanguage: 'ar', mode: 'browse', capital: 'Riyadh', regionCode: 'RYD' },
  { code: 'MA', iso3: 'MAR', name: 'Morocco', nameAr: 'المغرب', nameFr: 'Maroc', phonePrefix: '+212', currencyCode: 'MAD', defaultLanguage: 'ar', mode: 'browse', capital: 'Casablanca-Settat', regionCode: 'CAS' },
  { code: 'DZ', iso3: 'DZA', name: 'Algeria', nameAr: 'الجزائر', nameFr: 'Algérie', phonePrefix: '+213', currencyCode: 'DZD', defaultLanguage: 'ar', mode: 'browse', capital: 'Alger', regionCode: 'ALG' },
  { code: 'EG', iso3: 'EGY', name: 'Egypt', nameAr: 'مصر', nameFr: 'Égypte', phonePrefix: '+20', currencyCode: 'EGP', defaultLanguage: 'ar', mode: 'browse', capital: 'Cairo', regionCode: 'CAI' },
  { code: 'TR', iso3: 'TUR', name: 'Türkiye', nameAr: 'تركيا', nameFr: 'Turquie', phonePrefix: '+90', currencyCode: 'TRY', defaultLanguage: 'en', mode: 'browse', capital: 'Istanbul', regionCode: 'IST' },
  { code: 'CN', iso3: 'CHN', name: 'China', nameAr: 'الصين', nameFr: 'Chine', phonePrefix: '+86', currencyCode: 'CNY', defaultLanguage: 'zh', mode: 'browse', capital: 'Beijing', regionCode: 'BJS' },
  { code: 'SN', iso3: 'SEN', name: 'Senegal', nameAr: 'السنغال', nameFr: 'Sénégal', phonePrefix: '+221', currencyCode: 'XOF', defaultLanguage: 'fr', mode: 'browse', capital: 'Dakar', regionCode: 'DKR' },
  { code: 'CI', iso3: 'CIV', name: "Côte d'Ivoire", nameAr: 'ساحل العاج', nameFr: "Côte d'Ivoire", phonePrefix: '+225', currencyCode: 'XOF', defaultLanguage: 'fr', mode: 'browse', capital: 'Abidjan', regionCode: 'ABJ' },
];

const CURRENCIES = [
  { code: 'TND', name: 'Tunisian Dinar', symbol: 'د.ت', decimals: 3 },
  { code: 'EUR', name: 'Euro', symbol: '€', decimals: 2 },
  { code: 'USD', name: 'US Dollar', symbol: '$', decimals: 2 },
  { code: 'GBP', name: 'Pound Sterling', symbol: '£', decimals: 2 },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'CA$', decimals: 2 },
  { code: 'AED', name: 'UAE Dirham', symbol: 'د.إ', decimals: 2 },
  { code: 'SAR', name: 'Saudi Riyal', symbol: '﷼', decimals: 2 },
  { code: 'MAD', name: 'Moroccan Dirham', symbol: 'د.م.', decimals: 2 },
  { code: 'DZD', name: 'Algerian Dinar', symbol: 'د.ج', decimals: 2 },
  { code: 'EGP', name: 'Egyptian Pound', symbol: 'E£', decimals: 2 },
  { code: 'TRY', name: 'Turkish Lira', symbol: '₺', decimals: 2 },
  { code: 'CNY', name: 'Chinese Yuan', symbol: '¥', decimals: 2 },
  { code: 'XOF', name: 'West African CFA Franc', symbol: 'CFA', decimals: 0 },
];

const LANGUAGES = [
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', isRtl: true, sortOrder: 1 },
  { code: 'fr', name: 'French', nativeName: 'Français', isRtl: false, sortOrder: 2 },
  { code: 'en', name: 'English', nativeName: 'English', isRtl: false, sortOrder: 3 },
  { code: 'zh', name: 'Chinese', nativeName: '中文', isRtl: false, sortOrder: 4 },
];

function marketPolicyConfig(market: MarketDefinition): string {
  return JSON.stringify({
    verificationLevels: ['BASIC', 'VERIFIED', 'BUSINESS_VERIFIED'],
    // The rate itself lives in the Policy Engine (BASE 4% = 2% + 2%); this flag
    // only says the market participates, it never carries a percentage.
    commission: { enabled: true, policy: 'BASE' },
    market: {
      mode: market.mode,
      tradeEnabled: market.mode === 'trade',
      isDefault: market.code === 'TN',
      currencyCode: market.currencyCode,
      defaultLanguage: market.defaultLanguage,
      // No rate is known for a market until an Admin configures it.
      taxStatus: 'DECISION_REQUIRED',
      catalogue: market.code === 'TN' ? 'demo' : 'empty',
    },
  });
}

async function ensureLanguages(): Promise<void> {
  const existing = await db.select().from(languages);
  const known = new Set(existing.map((l) => l.code));
  for (const lang of LANGUAGES) {
    if (known.has(lang.code)) continue;
    await db.insert(languages).values({
      id: newId(),
      code: lang.code,
      name: lang.name,
      nativeName: lang.nativeName,
      isRtl: lang.isRtl,
      isActive: true,
      isDefault: false,
      sortOrder: lang.sortOrder,
    });
  }
}

async function ensureCurrencies(): Promise<void> {
  const existing = await db.select().from(currencies);
  const known = new Set(existing.map((c) => c.code));
  for (const currency of CURRENCIES) {
    if (known.has(currency.code)) continue;
    await db.insert(currencies).values({ id: newId(), ...currency, isActive: true });
  }
}

async function ensureMarket(market: MarketDefinition): Promise<'created' | 'updated'> {
  const [existing] = await db.select().from(countries).where(eq(countries.code, market.code)).limit(1);
  const config = marketPolicyConfig(market);

  let countryId: string;
  let outcome: 'created' | 'updated';

  if (existing) {
    countryId = existing.id;
    await db
      .update(countries)
      .set({
        iso3: market.iso3,
        name: market.name,
        nameAr: market.nameAr,
        nameFr: market.nameFr,
        phonePrefix: market.phonePrefix,
        currencyCode: market.currencyCode,
        defaultLanguage: market.defaultLanguage,
        isActive: true,
        activatedAt: existing.activatedAt ?? new Date(),
        policyConfig: config,
        updatedAt: new Date(),
      })
      .where(eq(countries.id, countryId));
    outcome = 'updated';
  } else {
    countryId = newId();
    await db.insert(countries).values({
      id: countryId,
      code: market.code,
      iso3: market.iso3,
      name: market.name,
      nameAr: market.nameAr,
      nameFr: market.nameFr,
      phonePrefix: market.phonePrefix,
      currencyCode: market.currencyCode,
      defaultLanguage: market.defaultLanguage,
      isActive: true,
      activatedAt: new Date(),
      policyConfig: config,
    });
    outcome = 'created';
  }

  const [region] = await db
    .select()
    .from(regions)
    .where(eq(regions.countryId, countryId))
    .limit(1);
  if (!region) {
    await db.insert(regions).values({
      id: newId(),
      countryId,
      name: market.capital,
      code: market.regionCode,
      isActive: true,
    });
  }

  return outcome;
}

async function tagDemoCatalogue(): Promise<number> {
  const [tn] = await db.select().from(countries).where(eq(countries.code, 'TN')).limit(1);
  if (!tn) return 0;
  const untagged = await db.select({ id: products.id }).from(products).where(isNull(products.countryId));
  if (untagged.length === 0) return 0;
  await db.update(products).set({ countryId: tn.id, updatedAt: new Date() }).where(isNull(products.countryId));
  return untagged.length;
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('seed-global-markets refuses to run with NODE_ENV=production');
  }

  await ensureLanguages();
  await ensureCurrencies();

  let created = 0;
  let updated = 0;
  for (const market of MARKETS) {
    const outcome = await ensureMarket(market);
    if (outcome === 'created') created += 1;
    else updated += 1;
  }

  const tagged = await tagDemoCatalogue();
  const active = await db.select().from(countries).where(eq(countries.isActive, true));

  console.log('Global markets seed complete.');
  console.log(`  markets: ${active.length} active (${created} created, ${updated} updated)`);
  console.log(`  currencies: ${CURRENCIES.length} ensured · languages: ${LANGUAGES.length} ensured`);
  console.log(`  demo products tagged with TN: ${tagged}`);
  console.log('  trade-enabled markets: TN only · tax rates configured: none (DECISION_REQUIRED)');
}

main()
  .catch((err) => {
    console.error('Global markets seed failed:', err);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
