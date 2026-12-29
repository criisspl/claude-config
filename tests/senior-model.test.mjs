// Runs the "Pick model" step of senior.yml with a fake `gh` that returns the PR's files.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WORKFLOW = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".github", "workflows", "senior.yml");
const step = fs.readFileSync(WORKFLOW, "utf8").split("- name: Pick model")[1].split("\n      - ")[0];
const script = step.split("run: |\n")[1].replace(/^ {10}/gm, "");

function pick(files, { event = "pull_request", ghExit = 0 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "senior-"));
  const out = path.join(dir, "out");
  const list = path.join(dir, "files.json");
  fs.writeFileSync(list, JSON.stringify(files.map(([filename, additions, previous_filename]) => ({ filename, additions, deletions: 0, previous_filename }))));
  // Like the real one: applies the --jq filter (last argument)
  fs.writeFileSync(path.join(dir, "gh"), `#!/usr/bin/env bash\n[ ${ghExit} = 0 ] || exit ${ghExit}\njq -r "\${@: -1}" "${list}"\n`, { mode: 0o755 });
  const r = spawnSync("bash", ["-e", "-c", script], {
    encoding: "utf8",
    env: { PATH: `${dir}:${process.env.PATH}`, EVENT: event, REPO: "o/r", PR: "1", GITHUB_OUTPUT: out },
  });
  assert.equal(r.status, 0, r.stderr);
  const model = fs.readFileSync(out, "utf8").trim();
  fs.rmSync(dir, { recursive: true });
  return model.replace("name=", "");
}

test("small PR with nothing sensitive: sonnet", () => {
  assert.equal(pick([["src/Button.tsx", 60], ["src/hooks/useCart.ts", 40]]), "sonnet");
  assert.equal(pick([["docs/authors.md", 3], ["src/tokens.css", 5]]), "sonnet");
});

test("over 100 lines in total: opus", () => {
  assert.equal(pick([["src/a.ts", 60], ["src/b.ts", 41]]), "opus");
});

test("sensitive file, however small: opus", () => {
  for (const f of [".github/workflows/ci.yml", "hooks/a.sh", "bin/cli.mjs", "scripts/deploy.mjs", ".claude/settings.json", "skills/x/SKILL.md", "src/auth/index.ts", "src/useAuth.ts", "src/authorize.ts", "app/LoginForm.tsx", "package.json", "apps/web/pnpm-lock.yaml", ".env.example", "db/migrations/1.ts", "Dockerfile"])
    assert.equal(pick([["src/a.ts", 1], [f, 1]]), "opus", f);
});

test("file moved out of a sensitive path: opus", () => {
  assert.equal(pick([["src/old.yml", 0, ".github/workflows/ci.yml"]]), "opus");
});

test("/senior, no files or gh failing: opus", () => {
  assert.equal(pick([["src/a.ts", 1]], { event: "issue_comment" }), "opus");
  assert.equal(pick([]), "opus");
  assert.equal(pick([["src/a.ts", 1]], { ghExit: 1 }), "opus");
});
