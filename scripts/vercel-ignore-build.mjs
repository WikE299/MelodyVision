#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { shouldBuildVercel } from "./release-policy.mjs";

function git(args) {
  const result = spawnSync("git", args, { encoding: "utf8" });
  if (result.status !== 0) return null;
  return result.stdout.trim();
}

const head = process.env.VERCEL_GIT_COMMIT_SHA || "HEAD";
const previous = process.env.VERCEL_GIT_PREVIOUS_SHA || `${head}^`;
const output = git(["diff", "--name-only", `${previous}...${head}`]) ??
  git(["diff", "--name-only", `${head}^`, head]);

if (output === null) {
  console.log("Unable to classify the change; continuing the Vercel build.");
  process.exit(1);
}

const files = output.split("\n").filter(Boolean);
const build = shouldBuildVercel(files);
console.log(build
  ? `Runtime files changed (${files.length}); continuing the Vercel build.`
  : `Only non-runtime files changed (${files.length}); skipping the Vercel build.`);

// Vercel's ignored build step uses 0 to cancel and 1 to continue.
process.exit(build ? 1 : 0);
