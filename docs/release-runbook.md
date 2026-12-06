# MelodyVision Release Runbook

## Purpose

MelodyVision releases are driven by versioned repository scripts. The Codex skill is a convenience wrapper; GitHub Actions and the repository remain the source of truth.

## Release modes

| Mode | Typical changes | Local/PR validation | Production smoke |
| --- | --- | --- | --- |
| `fast` | Documentation, workflow notes, Skill text | Only relevant Node tests when executable scripts or tests changed | No Vercel build for non-runtime changes |
| `standard` | Frontend, Next.js route, ordinary runtime code | Node tests, lint, production build | Homepage and readiness |
| `full` | Audio analysis, database semantics, agents, prompts, study protocol | Standard checks plus relevant Python or migration validation | Lightweight checks plus real audio when the audio path changed |

`auto` is the default and derives the mode from the diff against `origin/main`.

## Codex usage

Use ordinary language:

```text
Push this version and open a PR, but do not deploy it.
```

```text
Push this version to GitHub and deploy it online.
```

The second instruction authorizes both the PR stage and the production stage. Codex should use the `melodyvision-release` skill and repository commands instead of reconstructing the workflow.

## Terminal usage

Commit the intended change on a `codex/*` task branch, then run:

```bash
npm run release:pr -- --title "Describe the release"
```

This command:

1. classifies the diff;
2. runs and caches the required validation for the current commit;
3. pushes the branch;
4. creates or reuses its pull request;
5. waits for GitHub and Vercel Preview checks.

After review, deploy with:

```bash
npm run release:production -- --pr 33
```

This command merges the PR, waits for the Vercel Production deployment and matching GitHub smoke run, checks the public readiness endpoint, and prints the fixed production URL.

Additional commands:

```bash
npm run release:prepare -- --mode auto
npm run release:prepare -- --mode full --force
npm run release:status
```

Validation logs and resumable local state are stored under `.release/`, which is ignored by Git.

## Idempotence and failure handling

- Re-running `release:pr` reuses the existing PR for the current branch.
- Validation is skipped when the same commit and release mode already passed.
- Re-running `release:production` on a merged PR waits for or reads its existing production smoke run rather than creating another deployment.
- Normal releases never call `vercel deploy` or `vercel redeploy` directly.
- If a check fails, inspect `.release/logs/`, fix the cause, commit once, and rerun the same command.
- Migration changes remain an explicit production gate. Apply and verify the linked Supabase migration before merging runtime code that requires it.

## Cost controls

- CI classifies changed files before starting Node, Python, or PostgreSQL jobs.
- Full CI runs on the PR merge candidate, not a second time after merging `main`.
- Vercel skips builds when only documentation, tests, workflows, or Skill files changed.
- Production smoke always checks the homepage and readiness, but uploads and analyzes real audio only when the audio path changed or a manual run requests it.
- Paid DeepSeek, DashScope, and Seed Audio calls are never part of automatic release validation.

## Recovery

If the GitHub-to-Vercel integration is unavailable, follow the fallback and rollback commands in [deployment-online.md](./deployment-online.md). Do not use the fallback merely because a normal build is still running.
