<!-- BEGIN:nextjs-agent-rules -->
# Next.js version-specific guidance

Before changing Next.js APIs, routing, rendering, or configuration, read the relevant installed guide in `node_modules/next/dist/docs/`. If it is unavailable, check the installed Next.js version and consult matching official documentation. Unrelated edits do not require this step. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Release workflow

- For MelodyVision pull requests and production releases, use the repository release commands in `scripts/release.mjs`. Do not assemble an ad hoc sequence of repeated tests, `gh` polling, and Vercel CLI deployments.
- `npm run release:pr -- --title "..."` prepares the committed branch, pushes it, creates or reuses its PR, and waits for required checks.
- `npm run release:production -- --pr <number>` merges an approved PR, waits for the automatic Vercel production deployment and smoke workflow, and verifies the public readiness endpoint.
- A request to push or open a PR does not authorize merging or production deployment. A request that explicitly includes deployment does authorize the production command after required checks pass.
- Normal production releases use the GitHub-to-Vercel integration. Use direct Vercel CLI deployment only as a documented recovery path when that integration is unavailable.
