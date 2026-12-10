worktrees preservation notes
============================
list.txt           : git worktree list --porcelain (15 records)
p205-tests.tar.gz  : 3 untracked test files from /workspace/wt/p2-05-audit (detached HEAD a7fa4e7)
p205-tests.sha256  : SHA-256 of the 3 files (verified after extraction)
patches/           : git diff for worktrees with TRACKED modifications.
                     - p2-05-audit: changes are 100% untracked -> covered by p205-tests.tar.gz (no patch needed)
                     - p1-iso: only node_modules present (gitignored) -> no work to preserve
                     - all other worktrees: clean
