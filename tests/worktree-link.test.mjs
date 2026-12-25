import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOOK = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "hooks", "worktree-link.sh");

const git = (cwd, ...a) =>
  spawnSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd, encoding: "utf8" });

function scenario() {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "wt-")));
  const main = path.join(base, "main");
  fs.mkdirSync(main);
  git(main, "init", "-q", "-b", "main");
  fs.writeFileSync(path.join(main, "a.txt"), "a\n");
  git(main, "add", ".");
  git(main, "commit", "-q", "-m", "base");
  fs.mkdirSync(path.join(main, ".claude"));
  fs.writeFileSync(path.join(main, ".claude", "settings.local.json"), "{}\n");
  fs.writeFileSync(path.join(main, ".env.local"), "A=1\n");
  const wt = path.join(base, "wt");
  git(main, "worktree", "add", "-q", "-b", "feature/x", wt);
  return { main, wt };
}

const runCommand = (cwd, input = { cwd }) =>
  spawnSync("bash", [HOOK], { input: JSON.stringify(input), cwd, encoding: "utf8" });

test("worktree-link links settings.local.json and .env.local from the main repo", () => {
  const { main, wt } = scenario();
  assert.equal(runCommand(wt).status, 0);
  for (const f of [".claude/settings.local.json", ".env.local"]) {
    const p = path.join(wt, f);
    assert.ok(fs.lstatSync(p).isSymbolicLink(), f);
    assert.equal(fs.realpathSync(p), path.join(main, f));
  }
});

test("worktree-link is idempotent", () => {
  const { wt } = scenario();
  runCommand(wt);
  assert.equal(runCommand(wt).status, 0);
  assert.ok(fs.lstatSync(path.join(wt, ".env.local")).isSymbolicLink());
});

test("worktree-link does not overwrite what already exists in the worktree", () => {
  const { wt } = scenario();
  fs.writeFileSync(path.join(wt, ".env.local"), "OWN=1\n");
  runCommand(wt);
  assert.equal(fs.readFileSync(path.join(wt, ".env.local"), "utf8"), "OWN=1\n");
  assert.ok(!fs.lstatSync(path.join(wt, ".env.local")).isSymbolicLink());
  assert.ok(fs.lstatSync(path.join(wt, ".claude", "settings.local.json")).isSymbolicLink());
});

test("worktree-link creates nothing if the main repo lacks the file", () => {
  const { main, wt } = scenario();
  fs.rmSync(path.join(main, ".env.local"));
  runCommand(wt);
  assert.ok(!fs.existsSync(path.join(wt, ".env.local")));
});

test("worktree-link does nothing in the main repo or outside a repo", () => {
  const { main } = scenario();
  assert.equal(runCommand(main).status, 0);
  assert.ok(!fs.lstatSync(path.join(main, ".env.local")).isSymbolicLink());
  const removed = fs.mkdtempSync(path.join(os.tmpdir(), "wt-"));
  assert.equal(runCommand(removed).status, 0);
  assert.deepEqual(fs.readdirSync(removed), []);
});

test("worktree-link uses the cwd from the hook input", () => {
  const { wt } = scenario();
  assert.equal(runCommand(os.tmpdir(), { cwd: wt }).status, 0);
  assert.ok(fs.lstatSync(path.join(wt, ".env.local")).isSymbolicLink());
});
