#!/usr/bin/env node

import { appendFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { classifyReleaseFiles } from "./release-policy.mjs";

function readArg(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function git(args) {
  const result = spawnSync("git", args, { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr.trim() || `git ${args.join(" ")} failed`);
  return result.stdout.trim();
}

function resolveFiles() {
  const explicit = readArg("--files");
  if (explicit) return explicit.split(",");

  const head = readArg("--head") || "HEAD";
  let base = readArg("--base");
  if (!base && process.env.GITHUB_BASE_REF) base = `origin/${process.env.GITHUB_BASE_REF}`;
  if (!base) {
    try {
      base = git(["merge-base", head, "origin/main"]);
    } catch {
      base = `${head}^`;
    }
  }

  const separator = process.argv.includes("--two-dot") ? ".." : "...";
  return git(["diff", "--name-only", `${base}${separator}${head}`]).split("\n").filter(Boolean);
}

const classification = classifyReleaseFiles(resolveFiles());
const githubOutput = readArg("--github-output");

if (githubOutput) {
  const lines = [
    `mode=${classification.mode}`,
    `node=${classification.node}`,
    `python=${classification.python}`,
    `migrations=${classification.migrations}`,
    `vercel=${classification.vercel}`,
    `audio_smoke=${classification.audioSmoke}`,
  ];
  await appendFile(githubOutput, `${lines.join("\n")}\n`);
}

process.stdout.write(`${JSON.stringify(classification, null, 2)}\n`);
