# WASIT — Complete preservation snapshot (2026-12-10)

This branch (`preservation/complete-2026-12`) is the **index and artifact store** for the full
preservation run. It is based on `08a0423` (tip of `integration/unification-01`, PR #22).

Nothing here is merged into `master`. Nothing here rewrites history.

## What is preserved where

| Work | Where it lives | Branch |
| --- | --- | --- |
| Unified platform history (300 commits, 54 above master) | GitHub branch | `integration/unification-01` |
| Uncommitted work of the original worktree (26 modified + 63 untracked files) | GitHub branch | `preservation/original-dirty-2026-12` |
| P2-05 audit test drafts (3 untracked specs) | GitHub branch | `preservation/wt-p2-05-audit-2026-12` |
| 4 verification branches with 8 unique commits | GitHub branches (original names) | `verify/wcdc-11-stack`, `verify/wcdc-12-on-master`, `verify/wcdc-13-on-master`, `verify/wcdc-15-on-master` |
| Audit reports, delivery packs, reports, backups | This branch | `preservation/artifacts/**` |
| Prior preservation run (2026-12-09) manifests, bundles, patches | This branch | `preservation/prior/20261209T092811Z/**` |
| Restore bundles (all refs) | This branch | `preservation/bundles/*.bundle` |
| Snapshots taken before every preservation commit | This branch | `preservation/_snapshots/**` |
| Branch / worktree / commit inventories | This branch | `preservation/branches/*.tsv`, `preservation/worktrees/*.tsv` |
| File-level checksums (629 files) | This branch | `preservation/INVENTORY.tsv` |

## Directory map

```
preservation/
  README.md                 this file
  EXCLUSIONS.md             what is deliberately NOT on GitHub, and why
  RESTORE.md                step-by-step restore instructions
  INVENTORY.tsv             path, size, sha256, source, status for every preserved file
  branches/
    LOCAL-BRANCHES.tsv      80 local branches: head, remote presence, unique commits
    UNIQUE-COMMITS.tsv      8 commits that existed only locally
  worktrees/
    WORKTREES.tsv           19 worktrees: branch, HEAD, dirty count, preservation state
  artifacts/
    audit/                  /workspace/audit  (all phase audits incl. PHASE 2/3/4)
    reports/                /workspace/reports
    delivery/               /workspace/delivery
    backup/                 /workspace/backup
    smtp-setup/             /workspace/smtp-setup (templates and scripts only)
  prior/20261209T092811Z/   earlier preservation run (manifests, bundles, patches, reports)
  bundles/
    all-refs-2026-12-10.bundle              full history, all refs (verified)
    wasit-platform999-demo-20261122T101423Z.bundle  demo snapshot bundle (verified)
  _snapshots/
    original-20261210T121527Z/  patch + untracked archive + status + HEAD of the original worktree
    p205-20261210T121542Z/      same for /workspace/wt/p2-05-audit
    p1-iso/                     status + HEAD only (untracked content was node_modules)
```

## Provenance rules

- Every preservation branch was created from the **exact HEAD** of its source worktree.
- Snapshots (`_snapshots/`) were taken **before** any commit was built, so the original on-disk
  state can be re-derived byte-for-byte even if a branch is deleted.
- No source worktree was modified: no checkout, reset, clean, stash or branch switch was run in
  `/workspace/project/wasit-platform999`, `/workspace/wt/*` or `/workspace/integration`.

## Status legend

| Status | Meaning |
| --- | --- |
| `GITHUB` | Committed on a branch that exists on `Rhimi99/wasit-platform999` |
| `LOCAL_ONLY` | Deliberately kept off GitHub (size, personal data or secrets) — see `EXCLUSIONS.md` |
| `EXCLUDED_SECRET` | Contains credentials; never uploaded |
