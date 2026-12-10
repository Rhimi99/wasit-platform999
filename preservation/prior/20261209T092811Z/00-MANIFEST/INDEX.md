# WASIT — D1 Preservation Package

- Stamp: `20261209T092811Z`
- Repo: `/workspace/project/wasit-platform999`
- HEAD: `dbe4ac8fc206e4ce0df78dc31e8758e991cdbdd9` (branch `feat/obs-01-p2-5-monitoring-drills`)
- Working tree at capture: **49 changes** (26 modified + 23 untracked paths = 63 files)
- Refs captured: **127** (76 local branches, 47 remotes, 2 backup, 1 recovery, 1 tag)
- Worktrees: **15** records
- Reports: **43 directories / 389 files**
- Total package size: **~640 MB** (D1 384 MB + D2 228 MB + 32 MB discarded)

## Contents

| Path | What | Size |
| --- | --- | --- |
| `10-git/wasit-all-refs-20261209T092811Z.bundle` | every ref (142 heads), complete history | 25 MB |
| `10-git/wasit-tax-chain-20261209T092811Z.bundle` | 27-commit tax/pilot chain (f5a6aac) | 2.7 MB |
| `20-worktree/10-modified.patch` | 26 modified files (binary-safe) | 136 KB |
| `20-worktree/11-untracked.tar.gz` | 63 untracked files | 134 KB |
| `20-worktree/12-worktree-sha256.txt` | 89 file hashes (26+63) | 9 KB |
| `20-worktree/13-index.bin` | exact git index | 126 KB |
| `20-worktree/14-status.txt` | 49 status entries | 2 KB |
| `30-reports/ALL-AUDIT-20261209T092811Z.tar.gz` | 43 audit dirs, 389 files | 1.9 MB |
| `30-reports/FILES-sha256.txt` | hash of every report file | 47 KB |
| `30-reports/INDEX.tsv` | per-directory inventory | 3 KB |
| `30-reports/ALL-AUDIT-D1-ADDENDUM-20261209T092811Z.tar.gz` | 4 files created/updated after the main archive | 4.2 KB |
| `30-reports/FILES-CURRENT-sha256.txt` | hash of the final 392-file audit tree | 52 KB |
| `30-reports/SUPERSEDES.txt` | extraction order rule | 1 KB |
| `40-worktrees/list.txt` | 15 worktree records | 2 KB |
| `40-worktrees/p205-tests.tar.gz` | 3 detached-HEAD test files | 7 KB |
| `40-worktrees/p205-tests.sha256` | their hashes | 347 B |
| `60-assets/vendor-piper-20261209T092811Z.tar.gz` | 370 vendor files (TTS) | 260 MB |
| `60-assets/wasit-media-20261209T092811Z.tar.gz` | 114 media/artifact files | 94 MB |
| `70-secrets/SECRETS-FINGERPRINTS.txt` | names + sizes + SHA-256 only (D3) | 1 KB |
| `50-database/*.tar.gz` | **10 PostgreSQL clusters (D2, physical)** | 228 MB |
| `50-database/SHA256SUMS` | checksums of the 10 archives | 1 KB |
| `50-database/_discarded/` | first unverified pgdata attempt (do not restore) | 32 MB |

## Verification status

| Check | Result |
| --- | --- |
| `git bundle verify` (all-refs) | complete history |
| `git bundle verify` (tax chain) | complete history |
| patch reverse-apply | PASS |
| untracked 63/63 hashes | PASS |
| modified 26/26 hashes | PASS |
| p2-05 3/3 hashes | PASS |
| reports 389/389 hashes (main archive) | PASS |
| reports 392/392 hashes (main + addendum) | PASS |
| vendor 370/370 hashes | PASS |
| media 114/114 hashes | PASS |
| secret content in package | none |

## D2 — database preservation (added 2026-12-09T09:49Z)

| Check | Result |
| --- | --- |
| clusters discovered (by `PG_VERSION`) | 10 |
| clusters archived | **10 / 10** |
| extraction + metadata compare | 10/10 identical |
| extraction + SHA-256 compare | 27,090 / 27,090 identical |
| source unchanged (pre/post/final) | **ALL_SOURCES_UNCHANGED** |
| `sha256sum -c 50-database/SHA256SUMS` | 10/10 OK |
| PostgreSQL tools installed / used | **none** (no install, no server, no SQL) |

Report: `/workspace/audit/WASIT-D2-LOCAL-DATABASE-PRESERVATION/` (8 Arabic deliverables).
Note: the D1 reports archive (`30-reports/ALL-AUDIT-*.tar.gz`) is a D1 snapshot and does
not contain the D2 report directory; the D2 report will be included in the next
package refresh (or archived separately on request).

## Restore

See `06-BACKUP-AND-RESTORE-STRATEGY-AR.md` in
`/workspace/audit/WASIT-PHASE-0-PRESERVATION-PLAN/`.
