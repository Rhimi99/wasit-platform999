# Exclusions — work deliberately not uploaded to GitHub

Every item below was inventoried. None was deleted or modified. Each has a reason and a local path
so it can be preserved separately.

| # | Path | Size | Status | Reason |
| --- | --- | --- | --- | --- |
| 1 | `/workspace/secrets/` (3 files) | 16 KB | `EXCLUDED_SECRET` | Live credentials: super-admin password, demo credentials env, test DB env. Never uploaded, never printed. |
| 2 | `/workspace/pgdata/`, `/workspace/pgdata-afc10/`, `-demo/`, `-edge02/`, `-obs01/`, `-order01/`, `-p03test-20261208T085817Z/`, `-p205/`, `-pr10/`, `-rl01/` | several GB | `LOCAL_ONLY` | Physical PostgreSQL clusters: binary files plus personal data. Uploading them would leak user rows. |
| 3 | `/workspace/backups/` | 1.2 GB | `LOCAL_ONLY` | Database dumps and release backups. Size exceeds sane Git storage; contents include personal data. |
| 4 | `/workspace/recovery/` | 1.3 GB | `LOCAL_ONLY` | Large tarballs of previously ignored files and media. Size. |
| 5 | `/workspace/wasit-preservation/20261209T092811Z/50-database/` | 260 MB | `LOCAL_ONLY` | Physical DB snapshot (`pgdata-*.tar.gz` 33 MB + unverified run 32 MB + extracted data). Personal data. |
| 6 | `/workspace/wasit-preservation/20261209T092811Z/60-assets/` | 355 MB | `LOCAL_ONLY` | `vendor-piper-*.tar.gz` (272 MB) and `wasit-media-*.tar.gz` (98 MB). Size; media may contain personal content. |
| 7 | `/workspace/pglog-rl01/`, `/workspace/pgsock-rl01/` | 184 KB | `LOCAL_ONLY` | PostgreSQL runtime logs and sockets, machine-specific, no lasting value. |
| 8 | `node_modules/` in every worktree | multi-GB | `LOCAL_ONLY` | Reinstallable dependencies, ignored by git. |
| 9 | `/workspace/wt/p1-iso` untracked content | — | `LOCAL_ONLY` | The only untracked entries were `node_modules` and `packages/server/node_modules`. Nothing authored. |
| 10 | `/workspace/smtp-setup/*.env` (if generated at runtime) | — | `EXCLUDED_SECRET` | Only the `.template` and the two scripts were uploaded; no `.env` file existed at inventory time. |

## Why these are safe to leave out

- Items 2–6 are **derived** state: they can be rebuilt from the migrations, seeds and media that
  are already on GitHub, except for user data that must not be published.
- Item 1 is a credential store; publishing it would compromise the demo and test environments.

## What is still preserved for them

- Sizes, paths and status are recorded in `preservation/INVENTORY.tsv` and in the final audit
  report at `/workspace/audit/WASIT-COMPLETE-GITHUB-PRESERVATION/`.
- **Checksum lists** for the excluded database and asset payloads are uploaded (payloads are not):
  `preservation/prior/20261209T092811Z/50-database-metadata/SHA256SUMS` and
  `preservation/prior/20261209T092811Z/60-assets-metadata/SHA256SUMS`.
- `preservation/prior/20261209T092811Z/00-MANIFEST/SHA256-MASTER.txt` (uploaded) carries the
  2026-12-09 master checksums for the whole prior run.
