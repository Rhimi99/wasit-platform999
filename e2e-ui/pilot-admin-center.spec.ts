import { expect, test, type Page, type Route } from '@playwright/test';
import { dashboard, economics, events, evidence, operations, parties, users } from './fixtures';

/**
 * Isolated UI verification of /admin/pilot/center.
 *
 * The page, the router, the guards and the translations are the real ones. Only
 * the API is intercepted: no server, no database, no session, no cookie. That
 * boundary is deliberate and is stated in the report — this proves the screen
 * renders and behaves against a known contract, not that a live backend answers.
 */

const ROUTE = '/admin/pilot/center';
const SHOTS = process.env.UI_SHOTS_DIR ?? '/tmp/wasit-ui-shots';

type Role = keyof typeof users;

/** Every request the page makes, so "no hidden write" can be asserted. */
interface Recorded {
  method: string;
  url: string;
  body: string | null;
}

function json(route: Route, data: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify({ success: status < 400, data }),
  });
}

function failure(route: Route, status: number, code: string, message: string) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify({ success: false, error: { code, message } }),
  });
}

async function mockApi(page: Page, role: Role, options: { closeCondition?: 'ok' | 'refuse' } = {}) {
  const calls: Recorded[] = [];

  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    calls.push({ method, url: path, body: request.postData() });

    if (path === '/api/auth/me') return json(route, users[role]);
    // The dashboard shell loads these two before any page renders. Both are
    // reads, and both are answered so a 404 cannot be mistaken for a page fault.
    if (path === '/api/geo/markets') return json(route, { items: [], defaultMarket: null });
    if (path === '/api/notifications/unread-count') return json(route, { count: 0 });

    if (role !== 'ADMIN' && role !== 'SUPER_ADMIN') {
      // The server would answer 403 for every pilot route; mirroring that keeps
      // the client honest if it ever calls them before the guard renders.
      return failure(route, 403, 'FORBIDDEN', 'Forbidden');
    }

    if (method === 'GET' && path === '/api/admin/pilot/operations/dashboard') return json(route, dashboard);
    if (method === 'GET' && path === '/api/admin/pilot/operations') return json(route, { operations });
    if (method === 'GET' && path === '/api/admin/pilot/parties') return json(route, { parties });
    if (method === 'GET' && path === '/api/admin/pilot/evidence') return json(route, evidence);
    if (method === 'GET' && path === '/api/admin/pilot/economics') return json(route, economics);
    if (method === 'GET' && path === '/api/admin/pilot/events') return json(route, events);

    if (method === 'POST' && /^\/api\/admin\/pilot\/conditions\/[^/]+\/close$/.test(path)) {
      if (options.closeCondition === 'refuse') {
        return failure(
          route,
          409,
          'CONFLICT',
          'TAX_COMMISSION_TREATMENT_UNRESOLVED: no evidence attached: the condition stays open',
        );
      }
      return json(route, { code: 'X', status: 'CLOSED' });
    }

    return failure(route, 404, 'NOT_FOUND', `unmocked ${method} ${path}`);
  });

  return calls;
}

async function open(page: Page, role: Role, locale: 'ar' | 'en' = 'ar') {
  await page.addInitScript((l) => {
    window.localStorage.setItem('wasit.locale', l);
    // The consent banner is a global overlay; dismissing it keeps it from
    // covering the page in the screenshots. It has no bearing on this screen.
    window.localStorage.setItem(
      'wasit.consent',
      JSON.stringify({
        version: 1,
        categories: { necessary: true, preferences: false, analytics: false, marketing: false },
        decidedAt: new Date().toISOString(),
        id: 'consent_ui_verification',
      }),
    );
  }, locale);
  await page.goto(ROUTE);
}

const tab = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test.describe('loads and renders the operations centre', () => {
  test('the page loads with the title, status badge and the activation-blocked badge', async ({ page }) => {
    const errors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('pageerror', (e) => errors.push(e.message));

    await mockApi(page, 'SUPER_ADMIN');
    await open(page, 'SUPER_ADMIN');

    await expect(page.getByText('مركز إدارة وتشغيل التجربة التجارية التونسية')).toBeVisible();
    await expect(page.getByText('موقوفة', { exact: true })).toBeVisible();
    await expect(page.getByText('التفعيل موقوف', { exact: true })).toBeVisible();
    expect(errors, `console errors: ${errors.join(' | ')}`).toEqual([]);
  });

  test('the permanent notice says READY_FOR_APPROVAL is not a permission', async ({ page }) => {
    await mockApi(page, 'SUPER_ADMIN');
    await open(page, 'SUPER_ADMIN');
    const notice = page.getByText(/READY_FOR_APPROVAL تعني اكتمال التحضير التقني، ولا تعني إذناً بالتنفيذ/);
    await expect(notice).toBeVisible();
  });

  test('the gate reads REVIEW and the economics basis is stated', async ({ page }) => {
    await mockApi(page, 'SUPER_ADMIN');
    await open(page, 'SUPER_ADMIN');
    await expect(page.getByText('REVIEW', { exact: true })).toBeVisible();
    await expect(page.getByText(/MEASURED_AVERAGE/)).toBeVisible();
    await expect(page.getByText('ESTIMATED', { exact: true })).toBeVisible();
  });
});

test.describe('the seven tabs', () => {
  test('every tab opens and shows its own content', async ({ page }) => {
    await mockApi(page, 'SUPER_ADMIN');
    await open(page, 'SUPER_ADMIN');

    // 1 — status
    await expect(page.getByText('تقدم العينة المستهدفة')).toBeVisible();

    // 2 — conditions: five cards, all OPEN
    await tab(page, 'الشروط الخمسة').click();
    for (const title of [
      'حسم ضريبة عمولة الوساطة',
      'عرض تجاري صالح من مزود الدفع',
      'برنامج امتثال موثق',
      'المتطلبات القانونية والتعاقدية',
      'موافقة صاحب المنصة',
    ]) {
      await expect(page.getByText(title, { exact: true })).toBeVisible();
    }
    await expect(page.getByText('OPEN', { exact: true })).toHaveCount(5);
    await expect(page.getByText(/لا يمكن الإغلاق بلا مستند/).first()).toBeVisible();

    // 3 — parties
    await tab(page, 'البائعون والمشترون').click();
    await expect(page.getByText('SYN-seller-001')).toBeVisible();
    await expect(page.getByText('SYN-buyer-001')).toBeVisible();
    await expect(page.getByText('SYNTHETIC_VERIFIED').first()).toBeVisible();

    // 4 — operations
    await tab(page, 'العمليات').click();
    await expect(page.getByText('SYN-op-0001')).toBeVisible();
    await expect(page.getByText('SYN-op-0002')).toBeVisible();
    await expect(page.getByText(/الدفع لم يُتحقق بعد/)).toBeVisible();

    // 5 — evidence
    await tab(page, 'الأدلة والقياسات').click();
    for (const cls of ['MEASURED', 'VERIFIED', 'ESTIMATED', 'ASSUMED', 'UNKNOWN']) {
      await expect(page.getByText(cls, { exact: true }).first()).toBeVisible();
    }

    // 6 — economics
    await tab(page, 'الأداء الاقتصادي').click();
    await expect(page.getByText('النتائج الفعلية')).toBeVisible();
    await expect(page.getByText(/للتوضيح فقط/)).toBeVisible();

    // 7 — events
    await tab(page, 'سجل الأحداث').click();
    await expect(page.getByText('CASE_UPDATED').first()).toBeVisible();
    await expect(page.getByText(/سليمة/)).toBeVisible();
  });
});

test.describe('the ten protocol steps', () => {
  test('each operation shows ten steps and marks the reached ones', async ({ page }) => {
    await mockApi(page, 'SUPER_ADMIN');
    await open(page, 'SUPER_ADMIN');
    await tab(page, 'العمليات').click();

    const lists = page.locator('ol');
    await expect(lists).toHaveCount(2);

    // The first operation is recorded, so all ten chips are reached (dark).
    const first = lists.nth(0).locator('li');
    await expect(first).toHaveCount(10);
    for (let i = 0; i < 10; i += 1) {
      await expect(first.nth(i)).toHaveClass(/bg-slate-900/);
    }

    // The second stops at TERMS_CONFIRMED: six reached, four not.
    const second = lists.nth(1).locator('li');
    await expect(second).toHaveCount(10);
    await expect(second.nth(5)).toHaveClass(/bg-slate-900/);
    await expect(second.nth(6)).toHaveClass(/bg-slate-100/);
  });
});

test.describe('real and synthetic stay apart', () => {
  test('the counts and the synthetic card are labelled, not merged', async ({ page }) => {
    await mockApi(page, 'SUPER_ADMIN');
    await open(page, 'SUPER_ADMIN');

    await expect(page.getByText('عمليات فعلية', { exact: true })).toBeVisible();
    await expect(page.getByText('عمليات اصطناعية', { exact: true })).toBeVisible();
    await expect(page.getByText('مستبعدة من العينة والمؤشرات')).toBeVisible();

    await tab(page, 'الأداء الاقتصادي').click();
    await expect(page.getByText(/Illustrative only: what the synthetic records/)).toBeVisible();
    await expect(page.getByText(/Never a result/)).toBeVisible();
    // The measured block carries the real GMV; the synthetic block its own.
    await expect(page.getByText('250.00 TND').first()).toBeVisible();
    await expect(page.getByText('1,450.00 TND').first()).toBeVisible();
  });
});

test.describe('evidence, sources and owners', () => {
  test('every row carries a class, a source and the person who entered it', async ({ page }) => {
    await mockApi(page, 'SUPER_ADMIN');
    await open(page, 'SUPER_ADMIN');
    await tab(page, 'الأدلة والقياسات').click();

    await expect(page.getByText('MEASURED بلا مصدر مرفوض')).toBeVisible();
    await expect(page.getByText('UNKNOWN لا يتحول إلى صفر')).toBeVisible();
    await expect(page.getByText('ASSUMED لا يدخل النتائج الفعلية')).toBeVisible();
    await expect(page.getByText('الاصطناعي لا يدخل العينة')).toBeVisible();

    await expect(page.getByText('synthetic fixture')).toBeVisible();
    await expect(page.getByText('user-admin-1').first()).toBeVisible();
    // UNKNOWN renders as a dash, never as 0.
    const unknownRow = page.locator('tr').filter({ hasText: 'payment.feeAmount' });
    await expect(unknownRow.getByText('—', { exact: true }).first()).toBeVisible();
  });
});

test.describe('HT / TTC / SPLIT', () => {
  test('all three readings are shown side by side with no default selected', async ({ page }) => {
    await mockApi(page, 'SUPER_ADMIN');
    await open(page, 'SUPER_ADMIN');
    await tab(page, 'الأداء الاقتصادي').click();

    const table = page.locator('table').filter({ hasText: 'SPLIT' }).last();
    for (const convention of ['HT', 'TTC', 'SPLIT']) {
      await expect(table.getByText(convention, { exact: true })).toBeVisible();
    }
    await expect(page.getByText(/لا يختار النظام معاملة ضريبية/)).toBeVisible();
    await expect(page.getByText('1.67 TND')).toBeVisible();
    await expect(page.getByText('0.84 TND')).toBeVisible();
  });
});

test.describe('audit chain', () => {
  test('the chain reads valid and the gate blockers are listed', async ({ page }) => {
    await mockApi(page, 'SUPER_ADMIN');
    await open(page, 'SUPER_ADMIN');
    await tab(page, 'سجل الأحداث').click();

    await expect(page.getByText(/سلامة سلسلة التدقيق: سليمة/)).toBeVisible();
    await expect(page.getByText(/شرط انتقال ما زال مفتوحاً/)).toBeVisible();
    await expect(page.getByText('PARTY_REGISTERED').first()).toBeVisible();
  });
});

test.describe('nothing can be activated or executed', () => {
  test('the page issues reads only — every request is a GET', async ({ page }) => {
    const calls = await mockApi(page, 'SUPER_ADMIN');
    await open(page, 'SUPER_ADMIN');
    for (const name of ['الشروط الخمسة', 'البائعون والمشترون', 'العمليات', 'الأدلة والقياسات', 'الأداء الاقتصادي', 'سجل الأحداث']) {
      await tab(page, name).click();
    }
    await page.waitForTimeout(300);

    const writes = calls.filter((c) => c.method !== 'GET');
    expect(writes, `unexpected writes: ${JSON.stringify(writes)}`).toEqual([]);
    const allowed = new Set(['/api/auth/me', '/api/geo/markets', '/api/notifications/unread-count']);
    const outside = calls.filter((c) => !c.url.startsWith('/api/admin/pilot') && !allowed.has(c.url));
    expect(outside, `unexpected calls: ${JSON.stringify(outside)}`).toEqual([]);
  });

  test('no control offers to start a transaction, activate a market or pay', async ({ page }) => {
    await mockApi(page, 'SUPER_ADMIN');
    await open(page, 'SUPER_ADMIN');

    const forbidden = /تفعيل السوق|activate market|ابدأ التجربة|start (the )?pilot|start transaction|pay now|ادفع|تقديم عملية|submit operation/i;
    const buttons = await page.getByRole('button').allInnerTexts();
    const links = await page.getByRole('link').allInnerTexts();
    const offenders = [...buttons, ...links].filter((label) => forbidden.test(label));
    expect(offenders, `forbidden controls: ${offenders.join(' | ')}`).toEqual([]);
  });

  test('the capability notice is on screen, not only in the payload', async ({ page }) => {
    await mockApi(page, 'SUPER_ADMIN');
    await open(page, 'SUPER_ADMIN');
    await expect(page.getByText(/لا يمكن تفعيل السوق، ولا تسجيل معاملة حقيقية، ولا إغلاق شرط بلا دليل/)).toBeVisible();
  });
});

test.describe('the server refusal is what the screen shows', () => {
  test('closing a condition without evidence surfaces the 409 and keeps it OPEN', async ({ page }) => {
    const calls = await mockApi(page, 'SUPER_ADMIN', { closeCondition: 'refuse' });
    await open(page, 'SUPER_ADMIN');
    await tab(page, 'الشروط الخمسة').click();

    await page.getByRole('button', { name: 'إغلاق الشرط' }).first().click();

    await expect(page.getByText(/no evidence attached: the condition stays open/)).toBeVisible();
    // Still five open conditions: the UI did not pretend the close succeeded.
    await expect(page.getByText('OPEN', { exact: true })).toHaveCount(5);

    const closeCall = calls.find((c) => c.url.endsWith('/close'));
    expect(closeCall?.method).toBe('POST');
  });
});

test.describe('permissions', () => {
  for (const role of ['CUSTOMER', 'SUPPLIER', 'MERCHANT', 'COMPANY', 'SUPPORT'] as Role[]) {
    test(`${role} is refused the centre and its data`, async ({ page }) => {
      const calls = await mockApi(page, role);
      await open(page, role);

      await expect(page.getByText(/Forbidden: Admin area/)).toBeVisible();
      await expect(page.getByText('مركز إدارة وتشغيل التجربة التجارية التونسية')).toHaveCount(0);
      await expect(page.getByText('تقدم العينة المستهدفة')).toHaveCount(0);

      const pilotCalls = calls.filter((c) => c.url.startsWith('/api/admin/pilot'));
      expect(pilotCalls, `${role} must not reach pilot data`).toEqual([]);
    });
  }

  for (const role of ['ADMIN', 'SUPER_ADMIN'] as Role[]) {
    test(`${role} reaches the centre`, async ({ page }) => {
      await mockApi(page, role);
      await open(page, role);
      await expect(page.getByText('مركز إدارة وتشغيل التجربة التجارية التونسية')).toBeVisible();
      await expect(page.getByText('تقدم العينة المستهدفة')).toBeVisible();
    });
  }

  test('the page asks for no security surface', async ({ page }) => {
    const calls = await mockApi(page, 'SUPER_ADMIN');
    await open(page, 'SUPER_ADMIN');
    await page.waitForTimeout(300);
    const security = calls.filter((c) => /security|staff|permission|role/i.test(c.url));
    expect(security, `unexpected security calls: ${JSON.stringify(security)}`).toEqual([]);
  });
});

test.describe('server sentences are translated, not echoed (F-01)', () => {
  test('the Arabic screen shows Arabic reasons, conditions and owners', async ({ page }) => {
    await mockApi(page, 'SUPER_ADMIN');
    await open(page, 'SUPER_ADMIN');

    // Status note: the server sends English prose; the screen shows its own text.
    await expect(page.getByText(/العينة مكتملة، لكن شرط انتقال واحد على الأقل ما زال مفتوحاً/)).toBeVisible();
    await expect(page.getByText(/The sample is complete, but at least one transition condition/)).toHaveCount(0);

    // Gate reason with the count filled in from the payload.
    await expect(page.getByText('5 شرط انتقال ما زال مفتوحاً — راجع تبويب الشروط الخمسة.')).toBeVisible();
    await expect(page.getByText('العينة المقاسة لم تستوفِ البروتوكول بعد.')).toBeVisible();
    await expect(page.getByText(/transition condition\(s\) are open/)).toHaveCount(0);

    // Sample check labels are translated; the measured detail stays numeric.
    await expect(page.getByText(/حجم العينة/)).toBeVisible();
    await expect(page.getByText(/SAMPLE_SIZE/)).toHaveCount(0);

    await tab(page, 'الشروط الخمسة').click();
    await expect(page.getByText('معالجة ضريبية موثقة لعمولة الوساطة')).toBeVisible();
    await expect(page.getByText('مستشار جبائي').first()).toBeVisible();
    await expect(page.getByText(/Documented tax treatment of the intermediary commission/)).toHaveCount(0);

    await tab(page, 'العمليات').click();
    await expect(page.getByText(/الدفع لم يُتحقق بعد · العمولة لم تُحتسب بعد/)).toBeVisible();
    await expect(page.getByText(/payment not verified yet/)).toHaveCount(0);
  });

  test('an unknown code falls back to the server sentence instead of a raw key', async ({ page }) => {
    // Registered after `mockApi`: Playwright matches the most recent route first,
    // so the catch-all must be installed before this override.
    await mockApi(page, 'SUPER_ADMIN');
    await page.route('**/api/admin/pilot/operations/dashboard', (route) =>
      json(route, {
        ...dashboard,
        gate: { ...dashboard.gate, reasons: ['A reason this build has no translation for.'], reasonCodes: ['FUTURE_CODE'] },
      }),
    );
    await open(page, 'SUPER_ADMIN');
    await expect(page.getByText('A reason this build has no translation for.')).toBeVisible();
    await expect(page.getByText(/admin\.pilotCenter\./)).toHaveCount(0);
  });
});

test.describe('translation', () => {
  test('the English locale renders the same screen with English labels', async ({ page }) => {
    await mockApi(page, 'SUPER_ADMIN');
    await open(page, 'SUPER_ADMIN', 'en');

    await expect(page.getByText('Tunisian commercial pilot — operations centre')).toBeVisible();
    await expect(page.getByText('Activation blocked', { exact: true })).toBeVisible();
    await expect(page.getByText('Sample progress')).toBeVisible();
    await tab(page, 'Five conditions').click();
    await expect(page.getByText('Tax treatment of the intermediary commission', { exact: true })).toBeVisible();
    // No key leaked into the DOM.
    await expect(page.getByText(/admin\.pilotCenter\./)).toHaveCount(0);
  });
});

test.describe('screenshots', () => {
  test('capture every tab for the report', async ({ page }) => {
    await mockApi(page, 'SUPER_ADMIN');
    await open(page, 'SUPER_ADMIN');
    await page.setViewportSize({ width: 1440, height: 1000 });

    const tabs: [string, string][] = [
      ['01-status', 'حالة التجربة'],
      ['02-conditions', 'الشروط الخمسة'],
      ['03-parties', 'البائعون والمشترون'],
      ['04-operations', 'العمليات'],
      ['05-evidence', 'الأدلة والقياسات'],
      ['06-economics', 'الأداء الاقتصادي'],
      ['07-events', 'سجل الأحداث'],
    ];
    await page.screenshot({ path: `${SHOTS}/00-status-default.png`, fullPage: true });
    for (const [file, label] of tabs) {
      await tab(page, label).click();
      await page.waitForTimeout(150);
      await page.screenshot({ path: `${SHOTS}/${file}.png`, fullPage: true });
    }
  });

  test('capture the refusal and the denied role', async ({ page }) => {
    await mockApi(page, 'SUPER_ADMIN', { closeCondition: 'refuse' });
    await open(page, 'SUPER_ADMIN');
    await tab(page, 'الشروط الخمسة').click();
    await page.getByRole('button', { name: 'إغلاق الشرط' }).first().click();
    await expect(page.getByText(/no evidence attached/)).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/08-condition-refused.png`, fullPage: true });

    const second = await page.context().newPage();
    await mockApi(second, 'CUSTOMER');
    await second.addInitScript(() => {
      window.localStorage.setItem('wasit.locale', 'ar');
      window.localStorage.setItem(
        'wasit.consent',
        JSON.stringify({
          version: 1,
          categories: { necessary: true, preferences: false, analytics: false, marketing: false },
          decidedAt: new Date().toISOString(),
          id: 'consent_ui_verification',
        }),
      );
    });
    await second.goto(ROUTE);
    await expect(second.getByText(/Forbidden: Admin area/)).toBeVisible();
    await second.screenshot({ path: `${SHOTS}/09-customer-denied.png`, fullPage: true });
    await second.close();
  });
});
