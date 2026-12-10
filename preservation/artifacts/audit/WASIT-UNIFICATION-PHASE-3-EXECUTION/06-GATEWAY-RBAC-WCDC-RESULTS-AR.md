# 06 — نتائج Tool Gateway · RBAC/العزل · WCDC

**الحكم:** **PASS** — 21 ملفاً · **445 حالة** · 0 فاشلة

---

## 1. Tool Gateway — 3 ملفات · 109 حالات

| الملف | الحالات | النتيجة |
| --- | --- | --- |
| `tests/r2-tool-gateway.test.ts` | 58 | ✅ |
| `tests/ai-gateway-enforcement-01.test.ts` | 34 | ✅ |
| `tests/ai-killswitch-fleet-01.test.ts` | 17 | ✅ |

يثبت: بوابة أدوات واحدة، فرض القدرات، ومفتاح الإيقاف على مستوى الأسطول — على قاعدة حقيقية بجلسات متعددة.

## 2. RBAC والعزل — 10 ملفات · 167 حالة

| الملف | الحالات | النتيجة |
| --- | --- | --- |
| `tests/perm01-admin-revenue-report.test.ts` | 17 | ✅ |
| `tests/perm01a-staff-desk-access.test.ts` | 18 | ✅ |
| `tests/perm01b-inventory-product-permissions.test.ts` | 15 | ✅ |
| `tests/perm01c-rbac-cleanup.test.ts` | 23 | ✅ |
| `tests/rbac02-staff-management.test.ts` | 19 | ✅ |
| `tests/sec04b-entity-read-access.test.ts` | 12 | ✅ |
| `tests/unit/agent-scope-contract.test.ts` | 23 | ✅ |
| `tests/unit/agent-scope-enforcement.test.ts` | 9 | ✅ |
| `tests/unit/agent-scope-isolation.test.ts` | 21 | ✅ |
| `tests/a2-agent-scope.test.ts` | 10 | ✅ |

يثبت: الصلاحية تُفرض في الخادم (403 فعلي)، والعزل بين المستخدمين/الوكلاء قائم، ومكاتب الـstaff محجوبة عن غير المخوّلين.

## 3. WCDC — 8 ملفات · 169 حالة

| الملف | الحالات | النتيجة |
| --- | --- | --- |
| `tests/wcdc-01.test.ts` | 32 | ✅ |
| `tests/wcdc-01-rules.test.ts` | 13 | ✅ |
| `tests/wcdc-02-delegation.test.ts` | 12 | ✅ |
| `tests/wcdc-06-review-followups.test.ts` | 17 | ✅ |
| `tests/wcdc-10-delegation-cap.test.ts` | 32 | ✅ |
| `tests/wcdc-emergency-unblock-hardening.test.ts` | 27 | ✅ |
| `tests/wcdc-f08-recovery-ui.test.ts` | 16 | ✅ |
| `tests/wcdc-hardening.test.ts` | 20 | ✅ |

## 4. ملاحظة

هذه المجموعات كانت **كلها** في قائمة «محظورة بلا قاعدة» في PHASE 2. اليوم نُفِّذت كاملة على PostgreSQL 16.16
ولم تُظهر أي انحدار ناتج عن دمج الفروع الثمانية.
