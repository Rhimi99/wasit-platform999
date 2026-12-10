# 03 — الفروع والـcommits

---

## 1. الحصيلة

| القياس | قبل الجولة | بعد الجولة |
| --- | --- | --- |
| فروع محلية | 77 | **80** (+3 حفظ) |
| فروع بعيدة | 48 | **87** |
| فروع محلية موجودة بعيداً بالاسم نفسه | 46 | **80 / 80** |
| فروع بـcommits فريدة | **4** (8 commits) | **0** |
| فروع بعيدة بلا نظير محلي | 2 | 7 (لم تُمَس) |

## 2. الـcommits الثمانية التي كانت محلية فقط — الآن على GitHub

| الفرع | commit | الموضوع |
| --- | --- | --- |
| `verify/wcdc-11-stack` | `178b704` | integration: WCDC-02 (PR #11) onto master |
| `verify/wcdc-11-stack` | `fa3e5ba` | integration: WCDC-06 (PR #13) onto WCDC-02 |
| `verify/wcdc-11-stack` | `afadca1` | integration: WCDC-10 (PR #15) onto WCDC-06 |
| `verify/wcdc-11-stack` | `44bd3fb` | integration: WCDC-04 (PR #12) onto the delegation stack |
| `verify/wcdc-11-stack` | `6c4e94f` | integration: WCDC-08 (PR #14) CI filters |
| `verify/wcdc-12-on-master` | `f39ff49` | verify: WCDC-04 (PR #12) on master |
| `verify/wcdc-13-on-master` | `c4ef5e4` | verify: WCDC-06 (PR #13) on master |
| `verify/wcdc-15-on-master` | `66bf453` | verify: WCDC-10 (PR #15) on master |

رُفعت **بأسمائها الأصلية**، بلا force، وكلها refs جديدة لم تستبدل شيئاً.

## 3. الفروع الجديدة (حفظ)

| الفرع | الأساس | commits | المحتوى |
| --- | --- | --- | --- |
| `preservation/complete-2026-12` | `08a0423` | 5 | فهرس + تقارير + حزم + بصمات |
| `preservation/original-dirty-2026-12` | `dbe4ac8` | 1 | 89 ملفاً من المستودع الأصلي |
| `preservation/wt-p2-05-audit-2026-12` | `a7fa4e7` | 1 | 3 مواصفات اختبار |

## 4. الفروع الـ33 التي كانت بلا نظير بعيد

كلها كانت **بلا commits فريدة** (محتواها داخل الفروع المرفوعة أو مساوٍ لـ`master`)، ومع ذلك رُفعت
بأسمائها لتكتمل المرآة: `afc-05`, `afc-10`, `feat/ai-tool-gateway-enforcement-01`,
`feat/obs-01-p2-1..5`, `feature/*` (20)، `fix/obs-01-p0-3-scheduler-silence`,
`preview/global-market-activation-01`. لم تُنشئ أي كائن جديد في Git (SHAs موجودة مسبقاً).

## 5. الفروع البعيدة السبعة بلا نظير محلي

`demo/public-url`, `demo/security-03`, `docs/wcdc-edge-01-assessment`, `feat/wcdc-01-security-center`,
`fix/p0-01-dependency-advisories`, `fix/p0-02-staging-secrets-defaults`, `fix/voice-pack-repair-01` —
**لم تُمَس ولم تُحذف**. وجودها على GitHub سابق لنا.

## 6. ملاحظة على `preservation/persist-02`

فرع محلي قديم (بلا commits فريدة). لم يُرفع لأنه لا يحمل عملاً غير محفوظ؛ اسمه مسجّل في
`LOCAL-BRANCHES.tsv`. يمكن رفعه لاحقاً إن رغبت.

## 7. الجدول الكامل

`preservation/branches/LOCAL-BRANCHES.tsv` (80 صفاً: الفرع، HEAD، وجود بعيد، عدد commits الفريدة، آخر تاريخ، الموضوع)
و`preservation/branches/UNIQUE-COMMITS.tsv` (8 صفوف).
