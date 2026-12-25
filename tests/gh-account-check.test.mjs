import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HOOK = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "hooks", "gh-account-check.sh");

function scenario({ remote, login, map = "" }) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "gh-")));
  const repo = path.join(base, "repo");
  fs.mkdirSync(repo);
  spawnSync("git", ["init", "-q"], { cwd: repo });
  if (remote) spawnSync("git", ["remote", "add", "origin", remote], { cwd: repo });
  const bin = path.join(base, "bin");
  fs.mkdirSync(bin);
  if (login !== null) {
    fs.writeFileSync(path.join(bin, "gh"), `#!/usr/bin/env bash\necho "${login}"\n`, { mode: 0o755 });
  }
  return { repo, bin, map };
}

// PATH without a real gh: only the mock, git and system utilities
function runCommand({ repo, bin, map }) {
  const dirs = [bin, ...["git", "bash", "sed", "cat", "jq"].map((c) => spawnSync("which", [c], { encoding: "utf8" }).stdout.trim()).filter(Boolean).map(path.dirname)];
  return spawnSync("bash", [HOOK], {
    input: JSON.stringify({ cwd: repo }),
    cwd: repo,
    encoding: "utf8",
    env: { PATH: [...new Set(dirs)].join(":"), HOME: os.tmpdir(), GH_ACCOUNT_MAP: map },
  });
}

test("gh-account-check stays quiet if the org=login pair is in GH_ACCOUNT_MAP (https)", () => {
  const r = runCommand(scenario({ remote: "https://github.com/acme/x.git", login: "acme-user", map: "acme=acme-user" }));
  assert.equal(r.status, 0);
  assert.ok(!/WARNING/i.test(r.stdout + r.stderr));
  assert.match(r.stdout, /acme-user/);
});

test("gh-account-check warns if they do not match (ssh)", () => {
  const r = runCommand(scenario({ remote: "git@github.com:acme/x.git", login: "criisspl" }));
  assert.equal(r.status, 0);
  assert.match(r.stdout, /WARNING/);
  assert.match(r.stdout, /criisspl/);
  assert.match(r.stdout, /acme/);
});

test("gh-account-check accepts a personal account with its own org", () => {
  const r = runCommand(scenario({ remote: "https://github.com/criisspl/claude-config.git", login: "criisspl" }));
  assert.equal(r.status, 0);
  assert.ok(!/WARNING/.test(r.stdout));
});

test("gh-account-check exits silently without a remote", () => {
  const r = runCommand(scenario({ remote: null, login: "criisspl" }));
  assert.equal(r.status, 0);
  assert.equal(r.stdout + r.stderr, "");
});

test("gh-account-check exits silently without gh", () => {
  const r = runCommand(scenario({ remote: "git@github.com:acme/x.git", login: null }));
  assert.equal(r.status, 0);
  assert.equal(r.stdout + r.stderr, "");
});
