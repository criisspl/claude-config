import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOOKS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "hooks");

function homeWith(lines) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "cost-"));
  fs.mkdirSync(path.join(home, ".cache", "claude-guard"), { recursive: true });
  if (lines) fs.writeFileSync(path.join(home, ".cache", "claude-guard", "cost.jsonl"), lines.map((l) => JSON.stringify(l)).join("\n") + "\n");
  return home;
}
const summary = (home, ...args) => spawnSync("bash", [path.join(HOOKS, "cost-report.sh"), ...args], { env: { ...process.env, HOME: home }, encoding: "utf8" });
const sessionData = (session, ts, branch, jira, models) => ({ ts, session, jira, branch, cwd: "/p", models });
const m = (model, input, output, cache_read, cache_write) => ({ model, input, output, cache_read, cache_write });

test("cost by branch: last line per session, prices by family and % of the dominant model", () => {
  const home = homeWith([
    sessionData("a", "2026-11-18T10:00:00+01:00", "feat/x", "", [m("claude-sonnet-5-5", 1, 1, 1, 1)]),
    sessionData("a", "2026-11-18T11:00:00+01:00", "feat/x", "", [m("claude-sonnet-5-5", 1000000, 20000, 5000000, 100000), m("claude-opus-5-5", 10000, 5000, 100000, 10000)]),
    sessionData("b", "2026-11-18T12:00:00+01:00", "other", "", [m("claude-opus-5-5", 9e6, 0, 0, 0)]),
  ]);
  const r = summary(home, "--branch", "feat/x");
  assert.equal(r.status, 0);
  // sonnet $2.95 + opus $0.21 = $3.16; 1,145,000 new tokens
  assert.equal(r.stdout.trim(), "1.1 M tokens · $3.16 · 93% Sonnet");
});

test("cost by jira and fable model", () => {
  const home = homeWith([sessionData("a", "2026-11-18T10:00:00+01:00", "x", "ABC-12", [m("claude-fable-5-2", 1000000, 0, 0, 0)])]);
  assert.equal(summary(home, "--jira", "ABC-12").stdout.trim(), "1 M tokens · $8.00 · 100% Fable");
});

test("cost: with no data, no sessions for that branch or old lines without branch it prints nothing", () => {
  assert.equal(summary(homeWith(), "--rama", "x").stdout, "");
  const home = homeWith([{ ts: "2026-11-18T10:00:00+01:00", session: "a", jira: "", cwd: "/p", models: [m("claude-sonnet-5-5", 1, 1, 1, 1)] }]);
  assert.equal(summary(home, "--branch", "x").stdout, "");
  assert.equal(summary(home, "--branch").status, 1);
});

test("cost-log saves branch", () => {
  const home = homeWith();
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "cl-"));
  spawnSync("git", ["init", "-q", "-b", "feat/branch-x"], { cwd: repo });
  const tp = path.join(repo, "t.jsonl");
  fs.writeFileSync(tp, JSON.stringify({ type: "assistant", message: { id: "1", model: "claude-sonnet-5-5", usage: { input_tokens: 5, output_tokens: 6 } } }) + "\n");
  spawnSync("bash", [path.join(HOOKS, "cost-log.sh")], { input: JSON.stringify({ transcript_path: tp, session_id: "s", cwd: repo }), env: { ...process.env, HOME: home }, encoding: "utf8" });
  const l = JSON.parse(fs.readFileSync(path.join(home, ".cache", "claude-guard", "cost.jsonl"), "utf8").trim());
  assert.equal(l.branch, "feat/branch-x");
});

function block(hook, input, env = {}) {
  const home = homeWith();
  const r = spawnSync("bash", [path.join(HOOKS, hook)], { input: JSON.stringify(input), env: { ...process.env, HOME: home, ...env }, encoding: "utf8" });
  const f = path.join(home, ".cache", "claude-guard", "bloqueos.jsonl");
  return { code: r.status, lines: fs.existsSync(f) ? fs.readFileSync(f, "utf8").trim().split("\n").map((x) => JSON.parse(x)) : [] };
}

test("read-guard and protect-config log blocks {ts,hook,motivo,cwd}", () => {
  const a = block("read-guard.sh", { tool_input: { file_path: "/p/yarn.lock" } });
  assert.equal(a.code, 2);
  assert.deepEqual(Object.keys(a.lines[0]).sort(), ["cwd", "hook", "motivo", "ts"]);
  assert.equal(a.lines[0].hook, "read-guard");
  const b = block("protect-config.sh", { tool_input: { file_path: "/p/tsconfig.json" } });
  assert.equal(b.code, 2);
  assert.equal(b.lines[0].hook, "protect-config");
});

test("rm-safety logs only when it blocks; without a block there is no log", () => {
  // copy of the hook in a temporary folder to control rm-safety.mode (it lives next to the script)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rm-"));
  fs.copyFileSync(path.join(HOOKS, "rm-safety.sh"), path.join(dir, "rm-safety.sh"));
  const runCommand = (mode, command) => {
    const home = homeWith();
    fs.writeFileSync(path.join(dir, "rm-safety.mode"), mode);
    const r = spawnSync("bash", [path.join(dir, "rm-safety.sh")], { input: JSON.stringify({ tool_input: { command } }), env: { ...process.env, HOME: home }, encoding: "utf8" });
    const f = path.join(home, ".cache", "claude-guard", "bloqueos.jsonl");
    return { code: r.status, lines: fs.existsSync(f) ? fs.readFileSync(f, "utf8").trim().split("\n").map((x) => JSON.parse(x)) : [] };
  };
  assert.equal(runCommand("observe", "rm -rf ~").lines.length, 0);
  assert.equal(runCommand("block", "rm -rf node_modules").lines.length, 0);
  const r = runCommand("block", "rm -rf ~");
  assert.equal(r.code, 2);
  assert.equal(r.lines[0].hook, "rm-safety");
  assert.equal(block("read-guard.sh", { tool_input: { file_path: "/p/src/a.ts" } }).lines.length, 0);
});
