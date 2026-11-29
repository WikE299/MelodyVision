---
name: melodyvision-release
description: Prepare, publish, and verify MelodyVision pull requests and production releases using the repository's cost-aware release automation. Use for requests to push, open a PR, deploy, release, check release status, or recover a failed MelodyVision deployment.
---

# MelodyVision Release

Work from `/Users/wangyu/MelodyVision`. Treat `scripts/release.mjs` and `docs/release-runbook.md` as the source of truth.

## Route the request

- Push, commit, or PR only: stop after `release:pr`. Do not merge or deploy.
- Explicit deployment or online release: run the PR stage, then `release:production` after checks pass.
- Status only: run `npm run release:status`; do not mutate GitHub or Vercel.
- Direct Vercel CLI deployment is a recovery path only.

## Workflow

1. Inspect the full current request, Git status, branch, and existing PR. Preserve unrelated user files.
2. Finish and commit the intended change on a `codex/*` branch. Do not run a separate broad validation first; the release command owns validation and caches it.
3. Publish with `npm run release:pr -- --title "<PR title>"`. Add `--no-wait` only when the user asked not to wait.
4. For an explicitly authorized production release, run `npm run release:production -- --pr <number>`.
5. Report the PR, merge SHA, public URL, selected release mode, and smoke result. Keep routine command output out of chat; inspect `.release/logs/` only on failure.

Before committing, stage only files that belong to the requested release. Never sweep unrelated untracked workspace files into the commit.

The commands are resumable. Re-run the same command after fixing a failure; do not create duplicate PRs, manually redeploy a successful commit, or repeatedly poll services outside the script.
