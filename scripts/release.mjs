#!/usr/bin/env node

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { classifyReleaseFiles } from "./release-policy.mjs";

const ROOT = process.cwd();
const RELEASE_DIR = `${ROOT}/.release`;
const LOG_DIR = `${RELEASE_DIR}/logs`;
const STATE_PATH = `${RELEASE_DIR}/state.json`;
const PUBLIC_URL = process.env.MELODYVISION_PRODUCTION_URL || "https://melodyvision-five.vercel.app";

function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

function hasFlag(name) {
  return process.argv.includes(name);
}

async function run(command, args, options = {}) {
  const { capture = true, logName, allowFailure = false, cwd = ROOT } = options;
  const chunks = [];
  const child = spawn(command, args, {
    cwd,
    env: process.env,
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
  });
  if (capture) {
    child.stdout.on("data", (chunk) => chunks.push(chunk));
    child.stderr.on("data", (chunk) => chunks.push(chunk));
  }
  const code = await new Promise((resolve) => child.on("close", resolve));
  const output = Buffer.concat(chunks).toString("utf8");
  if (logName) {
    await mkdir(LOG_DIR, { recursive: true });
    await writeFile(`${LOG_DIR}/${logName}.log`, output);
  }
  if (code !== 0 && !allowFailure) {
    const tail = output.trim().split("\n").slice(-30).join("\n");
    throw new Error(`${command} ${args.join(" ")} failed (${code})${tail ? `\n${tail}` : ""}`);
  }
  return { code, output: output.trim() };
}

async function git(args) {
  return (await run("git", args)).output;
}

async function loadState() {
  try {
    return JSON.parse(await readFile(STATE_PATH, "utf8"));
  } catch {
    return {};
  }
}

async function saveState(patch) {
  await mkdir(RELEASE_DIR, { recursive: true });
  const state = { ...(await loadState()), ...patch, updatedAt: new Date().toISOString() };
  await writeFile(STATE_PATH, `${JSON.stringify(state, null, 2)}\n`);
}

async function changedFiles() {
  let base;
  try {
    base = await git(["merge-base", "HEAD", "origin/main"]);
  } catch {
    base = "HEAD^";
  }
  const output = await git(["diff", "--name-only", `${base}...HEAD`]);
  return output.split("\n").filter(Boolean);
}

async function fingerprint(files) {
  const head = await git(["rev-parse", "HEAD"]);
  return createHash("sha256").update(`${head}\n${files.join("\n")}`).digest("hex");
}

function step(message) {
  console.log(`• ${message}`);
}

function done(message) {
  console.log(`✓ ${message}`);
}

async function prepare() {
  const files = await changedFiles();
  const detected = classifyReleaseFiles(files);
  const requestedMode = arg("--mode", "auto");
  const mode = requestedMode === "auto" ? detected.mode : requestedMode;
  if (!["fast", "standard", "full"].includes(mode)) throw new Error(`Unknown release mode: ${mode}`);
  const key = await fingerprint(files);
  const state = await loadState();
  if (!hasFlag("--force") && state.validatedFingerprint === key && state.validatedMode === mode) {
    done(`Validation already passed for this commit (${mode})`);
    return { mode, files, detected };
  }

  console.log(`Release mode: ${mode}`);
  console.log(`Changed files: ${files.length}`);
  const checks = [];
  if (detected.node || mode !== "fast") checks.push({ command: "npm", args: ["run", "test"], logName: "node-tests" });
  if (mode !== "fast") {
    checks.push({ command: "npm", args: ["run", "lint"], logName: "lint" });
    checks.push({ command: "npm", args: ["run", "build"], logName: "build" });
  }
  if (mode === "full" && detected.python) {
    checks.push({
      command: "python3",
      args: ["-m", "unittest", "discover", "-s", "tests", "-v"],
      logName: "python-audio",
      cwd: `${ROOT}/services/audio-analysis`,
    });
  }

  for (const { command, args, logName, cwd } of checks) {
    step(`${command} ${args.join(" ")}`);
    await run(command, args, { logName, cwd });
    done(logName);
  }
  if (detected.migrations) step("Production migration application remains an explicit release gate; CI validates the SQL.");
  await saveState({ validatedFingerprint: key, validatedMode: mode, classification: detected });
  done("Release preparation complete");
  return { mode, files, detected };
}

async function requireCleanTrackedTree() {
  const dirty = await git(["status", "--porcelain", "--untracked-files=no"]);
  if (dirty) throw new Error("Tracked files are not committed. Commit the intended release before creating the PR.");
}

async function currentPr() {
  const branch = await git(["branch", "--show-current"]);
  const result = await run("gh", ["pr", "list", "--head", branch, "--state", "all", "--limit", "1", "--json", "number,url,state,title"]);
  return JSON.parse(result.output || "[]")[0] || null;
}

async function waitForChecks(prNumber, timeoutMs = 30 * 60 * 1000) {
  const startedAt = Date.now();
  let lastSummary = "";
  while (Date.now() - startedAt < timeoutMs) {
    const result = await run("gh", ["pr", "checks", String(prNumber), "--json", "name,bucket,state,link"], { allowFailure: true });
    if (result.code !== 0 && !result.output) throw new Error("Unable to read PR checks.");
    const checks = JSON.parse(result.output || "[]");
    const summary = checks.map((check) => `${check.name}:${check.bucket}`).sort().join(" | ");
    if (summary && summary !== lastSummary) {
      step(summary);
      lastSummary = summary;
    }
    if (checks.length > 0 && checks.every((check) => ["pass", "skipping"].includes(check.bucket))) {
      done("PR checks passed");
      return;
    }
    const failed = checks.find((check) => ["fail", "cancel"].includes(check.bucket));
    if (failed) throw new Error(`PR check failed: ${failed.name} (${failed.link || failed.state})`);
    await new Promise((resolve) => setTimeout(resolve, 20_000));
  }
  throw new Error("Timed out waiting for PR checks.");
}

async function publishPr() {
  await requireCleanTrackedTree();
  const branch = await git(["branch", "--show-current"]);
  if (!branch || branch === "main") throw new Error("Create a codex/* task branch before publishing a PR.");
  await prepare();
  step(`Pushing ${branch}`);
  await run("git", ["push", "-u", "origin", branch], { logName: "git-push" });
  done("Branch pushed");

  let pr = await currentPr();
  if (!pr || pr.state !== "OPEN") {
    const title = arg("--title");
    if (!title) throw new Error("A new PR needs --title \"...\".");
    const bodyFile = arg("--body-file");
    const args = ["pr", "create", "--base", "main", "--head", branch, "--title", title];
    if (bodyFile) args.push("--body-file", bodyFile);
    else args.push("--body", "Automated MelodyVision release. Verification details are recorded by the release workflow.");
    const created = await run("gh", args, { logName: "pr-create" });
    pr = await currentPr();
    if (!pr) throw new Error(`PR creation did not return a readable PR. ${created.output}`);
  }
  console.log(`PR: ${pr.url}`);
  await saveState({ prNumber: pr.number, prUrl: pr.url, branch });
  if (!hasFlag("--no-wait")) await waitForChecks(pr.number);
}

async function waitForProductionSmoke(sha, timeoutMs = 25 * 60 * 1000) {
  const startedAt = Date.now();
  let lastStatus = "";
  while (Date.now() - startedAt < timeoutMs) {
    const result = await run("gh", [
      "run", "list", "--workflow", "Smoke Test Online Deployment", "--commit", sha,
      "--limit", "5", "--json", "databaseId,status,conclusion,url",
    ]);
    const runInfo = JSON.parse(result.output || "[]")[0];
    if (runInfo) {
      const status = `${runInfo.status}:${runInfo.conclusion || "pending"}`;
      if (status !== lastStatus) {
        step(`Production smoke ${status}`);
        lastStatus = status;
      }
      if (runInfo.status === "completed" && runInfo.conclusion === "success") {
        done("Production smoke passed");
        return runInfo;
      }
      if (runInfo.status === "completed") throw new Error(`Production smoke failed: ${runInfo.url}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 20_000));
  }
  throw new Error("Timed out waiting for the production deployment smoke test.");
}

async function deployProduction() {
  const prNumber = Number(arg("--pr", (await loadState()).prNumber));
  if (!prNumber) throw new Error("Specify --pr <number> or run release:pr first.");
  const raw = await run("gh", ["pr", "view", String(prNumber), "--json", "state,url,mergeCommit"]);
  let pr = JSON.parse(raw.output);
  if (pr.state === "OPEN") {
    await waitForChecks(prNumber);
    step(`Merging PR #${prNumber}`);
    await run("gh", ["pr", "merge", String(prNumber), "--merge", "--delete-branch"], { logName: "pr-merge" });
    done("PR merged");
    pr = JSON.parse((await run("gh", ["pr", "view", String(prNumber), "--json", "state,url,mergeCommit"])).output);
  }
  const sha = pr.mergeCommit?.oid;
  if (!sha) throw new Error(`PR #${prNumber} has no merge commit.`);
  const smoke = await waitForProductionSmoke(sha);

  step("Checking public readiness");
  const response = await fetch(`${PUBLIC_URL}/api/readiness`, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`Production readiness returned ${response.status}.`);
  const readiness = await response.json();
  if (readiness.status !== "ready") throw new Error(`Production is not ready: ${JSON.stringify(readiness)}`);
  done("Public deployment is ready");
  await saveState({ productionSha: sha, productionUrl: PUBLIC_URL, smokeUrl: smoke.url });
  console.log(`Production: ${PUBLIC_URL}`);
}

async function status() {
  const branch = await git(["branch", "--show-current"]);
  const head = await git(["rev-parse", "--short", "HEAD"]);
  const pr = await currentPr();
  const state = await loadState();
  console.log(JSON.stringify({ branch, head, pr, releaseState: state }, null, 2));
}

const command = process.argv[2] || "status";
try {
  if (command === "prepare") await prepare();
  else if (command === "pr") await publishPr();
  else if (command === "production") await deployProduction();
  else if (command === "status") await status();
  else throw new Error(`Unknown release command: ${command}`);
} catch (error) {
  console.error(`✗ ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
