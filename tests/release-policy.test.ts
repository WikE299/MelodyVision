import assert from "node:assert/strict";
import test from "node:test";
import { classifyReleaseFiles, shouldBuildVercel } from "../scripts/release-policy.mjs";

test("documentation-only changes use the fast path and skip Vercel", () => {
  const result = classifyReleaseFiles(["docs/deployment-online.md", "README.md"]);
  assert.equal(result.mode, "fast");
  assert.equal(result.node, false);
  assert.equal(result.vercel, false);
  assert.equal(shouldBuildVercel(result.files), false);
});

test("frontend changes use standard Node and Vercel validation", () => {
  const result = classifyReleaseFiles(["components/HomePageClient.tsx", "app/page.tsx"]);
  assert.equal(result.mode, "standard");
  assert.equal(result.node, true);
  assert.equal(result.vercel, true);
  assert.equal(result.audioSmoke, false);
});

test("audio changes use the full path and real-audio smoke", () => {
  const result = classifyReleaseFiles(["services/audio-analysis/app/analyzer.py"]);
  assert.equal(result.mode, "full");
  assert.equal(result.python, true);
  assert.equal(result.audioSmoke, true);
});

test("database migrations require full migration validation", () => {
  const result = classifyReleaseFiles(["supabase/migrations/20261129000000_example.sql"]);
  assert.equal(result.mode, "full");
  assert.equal(result.migrations, true);
  assert.equal(result.vercel, false);
});
