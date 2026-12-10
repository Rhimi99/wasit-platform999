# 07 — نتائج المسار المالي وLedger

**الحكم:** **PASS** — 26 ملفاً · **276 حالة** · 0 فاشلة · 0 متخطّاة

---

## 1. النتائج بالتفصيل

| الملف | الحالات |
| --- | --- |
| `money-path-invariants.test.ts` | 10 |
| `payments.test.ts` | 16 |
| `settlement-ledger.test.ts` | 9 |
| `payout-provider.test.ts` | 20 |
| `payout-engine.test.ts` | 11 |
| `payment-providers.test.ts` | 5 |
| `payment-adapters.test.ts` | 16 |
| `payment-methods.test.ts` | 10 |
| `payment-fee-policy.test.ts` | 2 |
| `m22-t1-payout-schema.test.ts` | 6 |
| `m22-t2-suborder-payout.test.ts` | 21 |
| `m23-t2-suborder-settlement.test.ts` | 20 |
| `m24-t21-refund-allocation-schema.test.ts` | 13 |
| `m24-t22-refund-allocation.test.ts` | 14 |
| `m24-t23-refund-suborder-status.test.ts` | 7 |
| `m24-t24-refund-attribution-view.test.ts` | 11 |
| `lc04-refund-external-proof.test.ts` | 6 |
| `lc04-refund-integrity-policy.test.ts` | 5 |
| `manual-payment-completion.test.ts` | 10 |
| `manual-payment-completion-guard.test.ts` | 4 |
| `order-commission-rate-fields.test.ts` | 2 |
| `order-confirmation-payment-guard.test.ts` | 12 |
| `revenue.test.ts` | 16 |
| `finance-routes.test.ts` | 16 |
| `unit/commission.test.ts` | 8 |
| `unit/revenue-scenario.test.ts` | 6 |
| **المجموع** | **276** |

> الجدول يسرد 26 ملفاً؛ مجموع الحالات 276 وكلها ✅.

## 2. الثوابت المُثبتة على قاعدة حقيقية

| الثابت | الملف |
| --- | --- |
| **`Payment ≠ Settlement`**: تأكيد الدفع لا يكتب `SETTLED` | `money-path-invariants` |
| `SETTLED` كاتبه الوحيد حدث `settlement.confirmed` من مزوّد يعلن `settlementEvidence` | `settlement-ledger` |
| رفض التسوية عند اختلاف المبلغ/العملة بلا مساس بالدفتر | `settlement-ledger` |
| العمولة 4% = 2% + 2% من `commission_policies` لا من الكود | `order-commission-rate-fields` · `payment-fee-policy` · `unit/commission` |
| تغيير سياسة الرسوم يغيّر النتيجة (مضاد Hardcoding) | `payment-fee-policy` |
| توزيع الاسترداد على sub-orders + الإسناد | `m24-t21…t24` |
| حماية إتمام الدفع اليدوي من التكرار/التجاوز | `manual-payment-completion-guard` |
| توزيع العوائد والسيناريوهات | `revenue` · `unit/revenue-scenario` |

## 3. ملاحظة

`manual` مزوّد **ديمو** (لا قدرة تسوية) ويعمل فقط مع `DEMO_PAYMENT_MODE=true` الذي يضبطه `vitest.config.ts`.
هذا ليس تجاوزاً: هو العقد المُوثَّق، وحالات `money-path-invariants` تُثبت أن حدث `settlement.confirmed`
من مزوّد ديمو **مرفوض**.
