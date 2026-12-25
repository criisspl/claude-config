import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOOKS = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "hooks");

function repoOnBranch(branch) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "hk-"));
  spawnSync("git", ["init", "-q", "-b", branch], { cwd: d });
  return d;
}

function runCommand(hook, toolInput, cwd = process.cwd()) {
  const r = spawnSync("bash", [path.join(HOOKS, hook)], { input: JSON.stringify({ tool_input: toolInput }), cwd, encoding: "utf8" });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const git = (command, cwd) => runCommand("git-safety.sh", { command }, cwd);
const config = (file_path) => runCommand("protect-config.sh", { file_path });

test("git-safety blocks a direct push to main", () => {
  assert.equal(git("git push origin main").code, 2);
  assert.equal(git("git push origin HEAD:main").code, 2);
  assert.equal(git("git push -u origin feature/x:main").code, 2);
});

test("git-safety blocks a push without refspec while on main", () => {
  assert.equal(git("git push", repoOnBranch("main")).code, 2);
  assert.equal(git("git push origin", repoOnBranch("main")).code, 2);
  assert.equal(git("git push", repoOnBranch("feature/x")).code, 0);
});

test("git-safety lets pushes to other branches through", () => {
  assert.equal(git("git push origin feature/x").code, 0);
  assert.equal(git("git push -u origin feature/main-tweak").code, 0);
});

test("git-safety checks each push on its own: no false positives and no gaps", () => {
  assert.equal(git("git push origin feature/x && git checkout main").code, 0);
  assert.equal(git("git push -u origin feature/x && gh pr create --base master").code, 0);
  assert.equal(git("git push origin HEAD", repoOnBranch("main")).code, 2);
  assert.equal(git("git push origin @", repoOnBranch("main")).code, 2);
  assert.equal(git("git push origin HEAD", repoOnBranch("feature/x")).code, 0);
  assert.equal(git("git push origin feature/x:refs/heads/main").code, 2);
});

test("git-safety blocks commit --no-verify", () => {
  assert.equal(git("git commit --no-verify -m 'x'").code, 2);
  assert.equal(git("git commit -m 'x' --no-verify").code, 2);
});

test("git-safety lets a normal commit through", () => {
  assert.equal(git("git commit -m 'feat: x'").code, 0);
  assert.equal(git("git commit -m 'explain --no-verify'").code, 0);
});

test("protect-config blocks lint, type and test configs", () => {
  for (const f of ["/p/.eslintrc.json", "/p/.eslintrc", "/p/.oxlintrc.json", "/p/.oxlintrc.jsonc", "/p/tsconfig.json", "/p/jest.config.ts", "/p/vitest.config.mjs"]) {
    const r = config(f);
    assert.equal(r.code, 2, f);
    assert.ok(r.err.length > 0, f);
  }
});

test("protect-config asks for confirmation on package.json, workflows and vite.config", () => {
  for (const f of ["/p/package.json", "/p/.github/workflows/ci.yml", "/p/vite.config.ts", "/p/.oxfmtrc.json"]) {
    const r = config(f);
    assert.equal(r.code, 0, f);
    const j = JSON.parse(r.out);
    assert.equal(j.hookSpecificOutput.hookEventName, "PreToolUse");
    assert.equal(j.hookSpecificOutput.permissionDecision, "ask");
    assert.ok(j.hookSpecificOutput.permissionDecisionReason.length > 0);
  }
});

test("protect-config says nothing about other files", () => {
  const r = config("/p/src/app.ts");
  assert.equal(r.code, 0);
  assert.equal(r.out, "");
});

const read = (file_path) => runCommand("read-guard.sh", { file_path });

test("read-guard blocks lockfiles", () => {
  for (const f of ["package-lock.json", "/x/yarn.lock", "/x/pnpm-lock.yaml", "composer.lock"]) {
    assert.equal(read(f).code, 2, f);
  }
});

test("read-guard blocks dist/ and .next/", () => {
  assert.equal(read("/p/dist/app.js").code, 2);
  assert.equal(read("dist/app.js").code, 2);
  assert.equal(read("/p/.next/cache/x").code, 2);
});

test("read-guard lets normal files through", () => {
  assert.equal(read("/p/src/index.ts").code, 0);
  assert.equal(read("/p/package.json").code, 0);
  assert.equal(read("/p/distribution/a.ts").code, 0);
});

function repoWithChanges(files) {
  const d = repoOnBranch("main");
  const g = (...a) => spawnSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", ...a], { cwd: d });
  fs.writeFileSync(path.join(d, "base.txt"), "base\n");
  g("add", "."); g("commit", "-q", "-m", "base");
  for (const [f, c] of Object.entries(files)) fs.writeFileSync(path.join(d, f), c);
  return d;
}
const stop = (cwd, extra = {}) => {
  const r = spawnSync("bash", [path.join(HOOKS, "stop-guard.sh")], { input: JSON.stringify({ cwd, ...extra }), cwd, encoding: "utf8" });
  return { code: r.status, out: r.stdout, err: r.stderr };
};

test("stop-guard warns about added console.log, debugger and .only(", () => {
  for (const line of ["console.log('x')", "debugger;", "describe.only('a', () => {})", "it.only('a', f)"]) {
    const d = repoWithChanges({ "base.txt": `base\n${line}\n` });
    const r = stop(d);
    assert.equal(r.code, 2, line);
    assert.match(r.err, /base\.txt/);
  }
});

test("stop-guard also looks at staged changes", () => {
  const d = repoWithChanges({ "base.txt": "base\nconsole.log(1)\n" });
  spawnSync("git", ["add", "."], { cwd: d });
  assert.equal(stop(d).code, 2);
});

test("stop-guard ignores lines that are not added and clean repos", () => {
  assert.equal(stop(repoWithChanges({})).code, 0);
  const d = repoWithChanges({ "base.txt": "console.log(1)\n" });
  spawnSync("git", ["add", "."], { cwd: d });
  spawnSync("git", ["-c", "user.email=t@t", "-c", "user.name=t", "commit", "-q", "-m", "x"], { cwd: d });
  assert.equal(stop(d).code, 0);
  assert.equal(stop(repoWithChanges({ "base.txt": "base\nconsole.warn(1)\n" })).code, 0);
});

test("stop-guard warns about package.json without a lockfile, not when it comes with it", () => {
  const only = repoWithChanges({ "package.json": "{}\n" });
  spawnSync("git", ["add", "."], { cwd: only });
  const r = stop(only);
  assert.equal(r.code, 2);
  assert.match(r.err, /lockfile/);
  const con = repoWithChanges({ "package.json": "{}\n", "package-lock.json": "{}\n" });
  spawnSync("git", ["add", "."], { cwd: con });
  assert.equal(stop(con).code, 0);
});

test("stop-guard does not loop: stop_hook_active exits with 0", () => {
  const d = repoWithChanges({ "base.txt": "base\nconsole.log(1)\n" });
  assert.equal(stop(d, { stop_hook_active: true }).code, 0);
});

test("stop-guard outside a repo exits with 0", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "hk-"));
  assert.equal(stop(d).code, 0);
});

test("git-safety blocks a force push with a + refspec", () => {
  for (const c of ["git push origin +main", "git push origin +feat", "git push -u origin +HEAD:feat", 'git push origin "+feat"']) {
    assert.equal(git(c, repoOnBranch("feat")).code, 2, c);
  }
});

test("git-safety blocks a push to main with global git options", () => {
  for (const c of ["git -C . push origin main", "git -C x push origin HEAD:main", "git -c k=v push origin main", "git --no-pager push origin master"]) {
    assert.equal(git(c, repoOnBranch("feat")).code, 2, c);
  }
});

test("git-safety blocks commit -n (= --no-verify)", () => {
  for (const c of ["git commit -n -m x", "git commit -m x -n", "git commit -nm x", "git commit -anm x", "git -C . commit -n -m x"]) {
    assert.equal(git(c).code, 2, c);
  }
});

test("git-safety blocks restore and checkout that discard everything", () => {
  for (const c of ["git restore .", "git checkout .", "git restore -- .", "git restore --worktree .", "git checkout HEAD .", "git restore --source=HEAD~1 ."]) {
    assert.equal(git(c).code, 2, c);
  }
});

test("git-safety does not block legitimate commands", () => {
  for (const c of ["git restore --staged file", "git restore --staged .", "git restore src/a.ts", "git checkout -b x", "git checkout feat",
    'git commit -m "fix -n flag"', "git commit -mnote", "git commit --amend -m x", "git push origin feat", "git push -u origin feat",
    "git -C x status", "git -c k=v push origin feat"]) {
    assert.equal(git(c, repoOnBranch("feat")).code, 0, c);
  }
});

const secret = (file_path, content) => runCommand("no-secret-leak.sh", { file_path, content });
const rep = (s, n) => s.repeat(n);

test("no-secret-leak detects keys from new providers", () => {
  for (const c of ["sk-ant-" + rep("x", 40), "sk-proj-" + rep("a1", 30), "sk-" + rep("b", 48),
    "github_pat_" + rep("A", 30), "xoxb-" + rep("1", 12), "xoxp-" + rep("2", 12) + "-abc"]) {
    assert.equal(secret("/p/src/a.ts", `const k = "${c}"`).code, 2, c);
  }
});

test("no-secret-leak: the exception for tests only applies to generic patterns", () => {
  assert.equal(secret("/p/a.test.ts", "api_key=" + rep("a", 24)).code, 0);
  assert.equal(secret("/p/a.spec.ts", "api_key=" + rep("a", 24)).code, 0);
  for (const c of ["AKIA" + rep("A", 16), "ghp_" + rep("a", 36), "sk-ant-" + rep("x", 40), "github_pat_" + rep("A", 30), "xoxb-" + rep("1", 12),
    "-----BEGIN RSA " + "PRIVATE KEY-----"]) {
    assert.equal(secret("/p/a.test.ts", c).code, 2, c);
    assert.equal(secret("/p/__fixtures__/a.json", c).code, 2, c);
  }
});

test("no-secret-leak lets normal text through", () => {
  for (const c of ["const risk-assessment = 1", "task-force-" + rep("a", 40), "sk-learn", "api_key=process.env.KEY"]) {
    assert.equal(secret("/p/src/a.ts", c).code, 0, c);
  }
});

test("blocking hooks exit with 2 if jq is missing", () => {
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), "nojq-"));
  for (const c of ["bash", "cat", "grep", "sed", "tr", "dirname", "readlink", "git", "date", "mkdir", "basename"]) {
    const p = spawnSync("which", [c], { encoding: "utf8" }).stdout.trim();
    if (p) fs.symlinkSync(p, path.join(bin, c));
  }
  const bash = spawnSync("which", ["bash"], { encoding: "utf8" }).stdout.trim();
  for (const h of ["git-safety", "no-secret-leak", "rm-safety", "protect-config", "read-guard", "no-screenshot-main"]) {
    const r = spawnSync(bash, [path.join(HOOKS, `${h}.sh`)], { input: "{}", env: { PATH: bin, HOME: bin }, encoding: "utf8" });
    assert.equal(r.status, 2, h);
    assert.match(r.stderr, /jq/, h);
  }
});

test("git-safety blocks deleting main/master/develop on the remote", () => {
  for (const c of ["git push origin --delete main", "git push origin :master", "git push -d origin develop"]) assert.equal(git(c).code, 2, c);
  assert.equal(git("git push origin --delete feature/x").code, 0);
  assert.equal(git('git commit -m "git push origin :main"').code, 0);
});

const rm = (command) => runCommand("rm-safety.sh", { command });
test("rm-safety: dangerous paths, /bin/rm and \\rm; no SQL false positives", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rm-"));
  fs.copyFileSync(path.join(HOOKS, "rm-safety.sh"), path.join(dir, "rm-safety.sh"));
  fs.writeFileSync(path.join(dir, "rm-safety.mode"), "block\n");
  const run = (command) => spawnSync("bash", [path.join(dir, "rm-safety.sh")], { input: JSON.stringify({ tool_input: { command } }), env: { ...process.env, HOME: dir }, encoding: "utf8" }).status;
  for (const c of ["rm -rf /", "rm -rf $HOME/*", "/bin/rm -rf /usr", "\\rm -rf ~", "rm -rf /home/csantos", "rm -rf /usr/*", "rm -rf /etc/*", "rm -rf /home/csantos/*"]) assert.equal(run(c), 2, c);
  for (const c of ["rm -rf node_modules", "rm -rf /usr/local/share/foo", 'git commit -m "do not run DROP TABLE users"', 'gh pr create --body "TRUNCATE TABLE x"']) assert.equal(run(c), 0, c);
});

test("no-secret-leak uses lib/secret-patterns: blocks a provider key in a test, lets a generic one through", () => {
  assert.equal(runCommand("no-secret-leak.sh", { file_path: "a.test.js", content: "AKIAABCDEFGHIJKLMNOP" }).code, 2);
  assert.equal(runCommand("no-secret-leak.sh", { file_path: "a.test.js", content: "api_key=abcdefghij1234567890abcd" }).code, 0);
  assert.equal(runCommand("no-secret-leak.sh", { file_path: "a.js", content: "api_key=abcdefghij1234567890abcd" }).code, 2);
});

test("db-visor only saves commands that run mysql/psql/sqlite3, not the ones that mention them", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "dbv-"));
  const file = path.join(home, ".config/herdr-app/data/db-ultima.json");
  const run = (command) => spawnSync("bash", [path.join(HOOKS, "db-visor.sh")], { input: JSON.stringify({ tool_name: "Bash", tool_input: { command } }), env: { ...process.env, HOME: home }, encoding: "utf8" });
  for (const c of ["cat > main.js <<EOF\nuse mysql here\nEOF", "ls ~/.claude/mcp/mysql-mcp.sh", "echo mysql"]) {
    run(c);
    assert.equal(fs.existsSync(file), false, c);
  }
  for (const c of ['mysql -e "select 1"', 'MYSQL_PWD=x mysql -B -e "x"', 'cd a && psql -c "x"']) {
    fs.rmSync(file, { force: true });
    run(c);
    assert.equal(fs.existsSync(file), true, c);
  }
});

const ctx = (prompt, tokens = 150000) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ctx-"));
  const t = path.join(dir, "t.jsonl");
  fs.writeFileSync(t, JSON.stringify({ type: "assistant", message: { usage: { input_tokens: tokens, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }) + "\n");
  const r = spawnSync("bash", [path.join(HOOKS, "ctx-guard.sh")], { input: JSON.stringify({ prompt, transcript_path: t }), encoding: "utf8" });
  return r.stdout;
};

test("ctx-guard blocks a hand-typed prompt past the limit", () => {
  assert.equal(JSON.parse(ctx("go on")).decision, "block");
  assert.equal(JSON.parse(ctx("look at the earlier <task-notification>")).decision, "block");
});

test("ctx-guard does not cut automatic task or subagent notices", () => {
  assert.equal(ctx("<task-notification>\n<task-id>x</task-id>"), "");
  assert.equal(ctx('<agent-message from="a1">\n[Subagent hand-back] ok'), "");
});

test("ctx-guard lets /clear through and does not block under the limit", () => {
  assert.equal(ctx("/clear"), "");
  assert.equal(ctx("go on", 50000), "");
});
