# سجل النسخ الاحتياطية — WASIT-TN-OWNER-ACTION-PACK-01

كل النسخ git bundles كاملة (كل الفروع)، مع SHA-256 واختبار استعادة فعلي (`git clone`).

| المرحلة | الملف | الحجم | SHA-256 | الاستعادة |
| --- | --- | --- | --- | --- |
| **قبل العمل** | `/workspace/backups/wasit-owner-action-pack-pre-20261205T194507Z.bundle` | 22 MB | `24053e94dc67a63552ffda0bed3dcada73f3e835b08a926e07ab9e0cd3fb3b85` | ✅ `origin/master` = `aa573e7` · `origin/feature/tn-owner-action-pack-01` = `4b7e42c` |
| **بعد العمل** | `/workspace/backups/wasit-owner-action-pack-post-20261205T195051Z.bundle` | 22 MB | `b1dca60f96e9d9c6caf300be2dd46cc99cf65041ab720bc96d06a35b32db52f0` | ✅ `origin/feature/tn-owner-action-pack-01` = `36c6ad5` · `origin/master` = `aa573e7` |

## أوامر التحقق

```bash
sha256sum -c /workspace/backups/wasit-owner-action-pack-post-20261205T195051Z.bundle.sha256
git clone /workspace/backups/wasit-owner-action-pack-post-20261205T195051Z.bundle /tmp/rc
git -C /tmp/rc log --oneline -1 origin/feature/tn-owner-action-pack-01   # 36c6ad5
git -C /tmp/rc log --oneline -1 origin/master                            # aa573e7
```

## الحالة

- `master` و`origin/master`: **`aa573e7`** — لم يُمسّا في أي مرحلة.
- الفرع: `feature/tn-owner-action-pack-01` @ **`36c6ad5`** (فوق `4b7e42c`).
- شجرة العمل: نظيفة بعد الـcommit.
- لا push، لا merge، لا حذف لأي نسخة سابقة.
