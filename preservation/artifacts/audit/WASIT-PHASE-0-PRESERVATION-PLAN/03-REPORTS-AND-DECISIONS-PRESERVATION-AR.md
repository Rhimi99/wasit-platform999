# 03 — حفظ التقارير والقرارات

**النطاق:** `/workspace/audit/` (خارج Git) + `docs/` (داخل Git).

---

## 1. نموذج المخزنين

| المخزن | المحتوى | في Git؟ | الخطر |
| --- | --- | --- | --- |
| `docs/` داخل المستودع | 114 ملف md · 184 ملفاً متتبعاً | ✅ **نعم** | 🟢 |
| `/workspace/audit/` | **42 مجلداً · 333 ملفاً · 156 تقريراً · 4.7MB** | ❌ **لا** | 🔴 |
| `/workspace/backups` + `/workspace/recovery` | أرشيفات وبundles | ❌ | 🟡 |

**الخلاصة:** التقارير الرسمية داخل `docs/` محمية بالـGit؛ تقارير التنفيذ والقرارات في `audit/` **ليست محمية بأي شيء**.

---

## 2. جرد المجلدات (42 قبل هذه الخطة)

| المجلد | ملفات | تقارير md | الحجم | آخر تعديل |
| --- | --- | --- | --- | --- |
| `WASIT-AI-GATEWAY-FINAL-RELEASE-GATE-01` | 1 | 1 | 28K | 2026-12-06 |
| `WASIT-AI-HUB-AUTH-DECISIONS-UPDATE` | 4 | 4 | 48K | 2026-12-08 |
| `WASIT-AI-HUB-FINAL-OWNER-SIGNOFF` | 8 | 7 | 72K | 2026-12-08 |
| `WASIT-AI-HUB-FINAL-SIGNOFF-VALIDATION` | 3 | 3 | 32K | 2026-12-08 |
| `WASIT-AI-HUB-OWNER-APPROVAL-GATE` | 2 | 2 | 40K | 2026-12-08 |
| `WASIT-AI-HUB-OWNER-DECISION-BRIEF` | 2 | 2 | 24K | 2026-12-08 |
| `WASIT-AI-HUB-P1-PREPARATION` | 10 | 10 | 100K | 2026-12-08 |
| `WASIT-AI-HUB-PHASE-0` | 16 | 16 | 184K | 2026-12-08 |
| `WASIT-AI-TOOL-GATEWAY-FINAL-INTEGRATION-REVIEW-01` | 1 | 1 | 32K | 2026-12-06 |
| `WASIT-AI-TOOL-GATEWAY-MERGE-01` | 1 | 1 | 16K | 2026-12-06 |
| `WASIT-AI-TOOL-GATEWAY-PRE-MERGE-HARDENING-01` | 1 | 1 | 20K | 2026-12-06 |
| `WASIT-AI20-SYSTEM-UNDERSTANDING` | 12 | 12 | 168K | 2026-12-08 |
| `WASIT-DEMO-RESTORATION-01` | 1 | 1 | 20K | 2026-12-06 |
| `WASIT-DEVELOPER-AGENT-PHASE-1` | 33 | 9 | 228K | 2026-12-08 |
| `WASIT-EMERGENCY-FORENSIC-AUDIT` | 35 | 6 | 264K | 2026-12-09 |
| `WASIT-FORENSIC-AUDIT-PHASE-2` | 38 | 10 | 248K | 2026-12-09 |
| `WASIT-FULL-PLATFORM-DEMO-ACCESS-01` | 1 | 1 | 24K | 2026-12-06 |
| `WASIT-FULL-PROJECT-INTEGRITY-AUDIT` | 62 | 11 | 328K | 2026-12-09 |
| `WASIT-LOCAL-BRANCHES-FORENSIC-INVENTORY-01` | 21 | 1 | 184K | 2026-12-06 |
| `WASIT-MARKETING-VIDEO-P2-FINAL-REVIEW` | 7 | 7 | 52K | 2026-12-08 |
| `WASIT-MARKETING-VIDEO-P2` | 8 | 5 | 1.1M | 2026-12-08 |
| `WASIT-MARKETING-VIDEO-PHASE-1` | 12 | 12 | 152K | 2026-12-08 |
| `WASIT-MASTER-SYNC-01` | 1 | 1 | 12K | 2026-12-06 |
| `WASIT-OBS-01-INITIAL-AUDIT` | 1 | 1 | 52K | 2026-12-06 |
| `WASIT-OBS-01-P0-2-ARCHITECTURE` | 1 | 1 | 44K | 2026-12-08 |
| `WASIT-OBS-01-P0-3-CONTROLLED-VITEST` | 2 | 1 | 24K | 2026-12-08 |
| `WASIT-OBS-01-P0-3-FINAL-47-47` | 3 | 1 | 28K | 2026-12-08 |
| `WASIT-OBS-01-P0-3-FINAL-CLOSURE` | 1 | 1 | 28K | 2026-12-07 |
| `WASIT-OBS-01-P0-3-FINAL-PRESERVATION` | 8 | 1 | 248K | 2026-12-08 |
| `WASIT-OBS-01-P0-3-FINAL-VALIDATION` | 1 | 1 | 20K | 2026-12-08 |
| `WASIT-OBS-01-P0-3-R1-FIX` | 1 | 1 | 20K | 2026-12-08 |
| `WASIT-OBS-01-P0-3-SCHEDULER-SILENCE-FIX` | 1 | 1 | 24K | 2026-12-06 |
| `WASIT-OBS-01-P0-3-VITEST-VALIDATION` | 1 | 1 | 16K | 2026-12-08 |
| `WASIT-OBS-01-P2-0-DECISIONS` | 1 | 1 | 24K | 2026-12-08 |
| `WASIT-OBS-01-P2-1-SECURE-HEARTBEAT` | 4 | 1 | 40K | 2026-12-08 |
| `WASIT-OBS-01-P2-2-EXTERNAL-WATCHDOG` | 3 | 1 | 32K | 2026-12-08 |
| `WASIT-OBS-01-P2-3-ALERT-ESCALATION` | 3 | 1 | 32K | 2026-12-08 |
| `WASIT-OBS-01-P2-4-MONITORING-DASHBOARD` | 4 | 1 | 252K | 2026-12-08 |
| `WASIT-OBS-01-P2-5-MONITORING-DRILLS` | 3 | 2 | 60K | 2026-12-08 |
| `WASIT-POST-MERGE-GIT-VERIFICATION-01` | 1 | 1 | 24K | 2026-12-06 |
| `WASIT-STRATEGIC-INVENTORY-AND-PRIORITY-AUDIT` | 8 | 8 | 120K | 2026-12-08 |
| `WASIT-UNIQUE-WORK-REVIEW-01` | 6 | 6 | 116K | 2026-12-06 |

---

## 3. ربط التقارير بالبرامج

| البرنامج | المجلدات | الحالة | مكان التوثيق الرسمي |
| --- | --- | --- | --- |
| **WCDC / Edge** | — (التقارير في `docs/`) | ✅ محمي | `docs/WCDC-01…F08`, `docs/EDGE-02…` |
| **OBS-01** | 14 مجلداً (`P0-2`, `P0-3` ×7, `P1-INITIAL`, `P2-0…P2-5`) | ⚠️ خارج Git | `docs/` (2 ملفات فقط) |
| **AI HUB / AI20** | 9 مجلدات | ⚠️ خارج Git | **لا شيء** |
| **Marketing Video** | 3 مجلدات | ⚠️ خارج Git | `docs/AI_MARKETING_VIDEO_AGENT.md` (معدّل، غير ملتزم) |
| **AI Tool Gateway** | 4 مجلدات + 1 | ⚠️ خارج Git | `docs/AI-*.md` (31 ملفاً ✅) |
| **التدقيق الجنائي 1 و2** | 2 مجلدات | ⚠️ خارج Git | — |
| **سلامة المشروع** | `WASIT-FULL-PROJECT-INTEGRITY-AUDIT` | ⚠️ خارج Git | — |
| **الاستراتيجي / العمل الفريد / الفروع** | 3 مجلدات | ⚠️ خارج Git | — |
| **Demo / Preservation / Master Sync** | 5 مجلدات | ⚠️ خارج Git | — |
| **Developer Agent** | 1 مجلد | ⚠️ خارج Git | — |

---

## 4. قرارات المالك والتصميمات (20 ملفاً)

| الملف | النوع |
| --- | --- |
| `AI-HUB-AUTH-DECISIONS-UPDATE/01-DECISION-REGISTER-UPDATE-AR.md` | سجل قرارات |
| `AI-HUB-FINAL-OWNER-SIGNOFF/01-SIGNOFF-SHEET-AR.md` | **توقيع مالك** |
| `AI-HUB-FINAL-OWNER-SIGNOFF/03-DECISIONS-D19-CL1-G1-G6-AR.md` | قرارات |
| `AI-HUB-FINAL-SIGNOFF-VALIDATION/01-APPROVALS-INVENTORY-AR.md` | جرد موافقات |
| `AI-HUB-OWNER-APPROVAL-GATE/OWNER-APPROVAL-GATE-AR.md` | **بوابة موافقة** |
| `AI-HUB-OWNER-APPROVAL-GATE/SIGNOFF-SHEET-AR.md` | **توقيع مالك** |
| `AI-HUB-OWNER-DECISION-BRIEF/01-DECISION-SHEET-AR.md` | ورقة قرار |
| `AI-HUB-P1-PREPARATION/01-DECISIONS-REGISTER-AR.md` | سجل قرارات |
| `AI-HUB-P1-PREPARATION/04-QUEUE-AND-TASKS-DESIGN-AR.md` | **تصميم** |
| `AI-HUB-P1-PREPARATION/07-P1-EXECUTION-PLAN-AR.md` | خطة تنفيذ |
| `AI-HUB-P1-PREPARATION/09-OWNER-APPROVALS-REQUIRED-AR.md` | موافقات مطلوبة |
| `AI-HUB-PHASE-0/12-OWNER-DECISIONS-REQUIRED-AR.md` | قرارات مطلوبة |
| `AI20-SYSTEM-UNDERSTANDING/03-AGENT-BY-AGENT-EXPLANATION-AR.md` | تصميم |
| `DEVELOPER-AGENT-PHASE-1/NEXT-PHASE-PLAN-AR.md` | خطة |
| `EMERGENCY-FORENSIC-AUDIT/06-RECOVERY-AND-RISK-PLAN-AR.md` | خطة استعادة |
| `FORENSIC-AUDIT-PHASE-2/10-OWNER-DECISIONS-REQUIRED-AR.md` | قرارات مطلوبة |
| `MARKETING-VIDEO-PHASE-1/OWNER-DECISIONS-AR.md` | قرارات مالك |
| `UNIQUE-WORK-REVIEW-01/APPROVED-DECISION-AR-NOTIFICATION-IN-APP-ONLY.md` | **قرار معتمد** |
| `UNIQUE-WORK-REVIEW-01/DECISION-REGISTER-AR.md` | سجل قرارات |
| `UNIQUE-WORK-REVIEW-01/RECOVERY-AND-MERGE-PLAN-AR.md` | خطة |

**ملاحظة:** سجل القرارات المعماري الرسمي `docs/ARCHITECTURE_DECISIONS.md` (AD-001…069) داخل Git، لكنه **معدّل وغير ملتزم** (ضمن الـ26).

---

## 5. الملفات المكررة (لا تُحذف)

| البصمة | النسخة 1 | النسخة 2 |
| --- | --- | --- |
| `0f1346c1…` | `EMERGENCY-FORENSIC-AUDIT/evidence/03-observability-test.diff` | `FORENSIC-AUDIT-PHASE-2/evidence/observability-test.full.diff` |
| `f782c069…` | `OBS-01-P2-2-EXTERNAL-WATCHDOG/typecheck.log` | `OBS-01-P2-3-ALERT-ESCALATION/typecheck.log` |

**الحكم:** تكرار ضئيل (2 من 333)؛ لا حاجة لتنظيف. تُحفظ كما هي حفاظاً على سياق كل تقرير.

---

## 6. خطة الحفظ

| # | الخطوة | الناتج | معيار القبول |
| --- | --- | --- | --- |
| 3.1 | أرشيف مضغوط لكل مجلد على حدة | `reports/<dir>.tar.gz` | فك + مقارنة بصمات |
| 3.2 | أرشيف إجمالي واحد | `reports/ALL-AUDIT-<stamp>.tar.gz` | ≤ 2MB |
| 3.3 | فهرس `INDEX.tsv` (المجلد، الملفات، البصمات، آخر تعديل) | ملف واحد | يطابق `sha256sum -c` |
| 3.4 | ملف `README.md` يربط كل مجلد ببرنامجه | داخل الأرشيف | تغطية 100% |
| 3.5 | نسخة ثانية في مخزن مستقل | `verify/reports/` | بصمات متطابقة |
| 3.6 | (اختياري) إدخال `audit/` في Git | `docs/audit/` | `git ls-files` غير فارغ |

**معيار القبول العام:** استعادة أي مجلد تعطي بصمات مطابقة 100%.

---

## 7. الاستعادة

```bash
tar -xzf reports/WASIT-AI-HUB-PHASE-0.tar.gz -C /workspace/audit/
cd /workspace/audit/WASIT-AI-HUB-PHASE-0 && sha256sum -c <manifest>
```
