# Restore guide

All commands are read-only until the final checkout into a **new** directory. Never run them inside
an existing worktree.

## 1. Branches

```bash
git clone https://github.com/Rhimi99/wasit-platform999.git wasit-restore
cd wasit-restore

git checkout integration/unification-01        # unified platform, 300 commits
git checkout preservation/original-dirty-2026-12   # original worktree state (89 files)
git checkout preservation/wt-p2-05-audit-2026-12   # 3 audit specs
git checkout verify/wcdc-11-stack               # 5 integration commits
git checkout verify/wcdc-12-on-master           # 1 verification commit
git checkout verify/wcdc-13-on-master           # 1 verification commit
git checkout verify/wcdc-15-on-master           # 1 verification commit
git checkout preservation/complete-2026-12      # this index + artifacts
```

## 2. Everything at once, without GitHub

```bash
git bundle verify all-refs-2026-12-10.bundle          # from preservation/bundles/
git clone all-refs-2026-12-10.bundle wasit-from-bundle
cd wasit-from-bundle && git branch -a
```

The bundle records a complete history (`git bundle verify` prints
"The bundle records a complete history.").

## 3. Re-deriving a dirty worktree byte-for-byte

```bash
cd preservation/_snapshots/original-20261210T121527Z
sha256sum -c SHA256SUMS.txt          # patch, archive, status, HEAD all verified

git clone https://github.com/Rhimi99/wasit-platform999.git /tmp/orig-restore
cd /tmp/orig-restore
git checkout dbe4ac8                 # the exact base recorded in HEAD.txt
git apply --binary /path/to/tracked.patch
tar -xzf /path/to/untracked.tar.gz
git status --porcelain --untracked-files=all   # compare with status.txt
```

The same procedure works for `_snapshots/p205-20261210T121542Z/`.

## 4. Artifacts

```bash
cd preservation/artifacts
# audit/, reports/, delivery/, backup/, smtp-setup/ mirror /workspace/<name> exactly
sha256sum -c <(awk -F'\t' 'NR>1{print $3"  "$1}' ../INVENTORY.tsv)
```

`INVENTORY.tsv` lists every preserved file with its size and SHA-256. The paths are relative to the
repository root, so the check runs from the repository root:

```bash
cd "$(git rev-parse --show-toplevel)"
awk -F'\t' 'NR>1 && $1 ~ /^preservation\// {print $3"  "$1}' preservation/INVENTORY.tsv | sha256sum -c
```

## 5. What cannot be restored from GitHub

See `EXCLUSIONS.md`. Database clusters, database dumps, the 355 MB asset archives and the secrets
store exist only on the original machine.
