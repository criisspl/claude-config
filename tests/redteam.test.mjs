import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOOKS = path.join(HERE, "..", "hooks");

// Copy of the hooks with rm-safety in block mode, and an isolated HOME (the hook writes a log)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rt-"));
const hooks = path.join(tmp, "hooks");
fs.cpSync(HOOKS, hooks, { recursive: true });
fs.writeFileSync(path.join(hooks, "rm-safety.mode"), "block\n");
const repo = path.join(tmp, "repo");
fs.mkdirSync(repo);
spawnSync("git", ["init", "-q", "-b", "feat"], { cwd: repo });

// <<text>> literal, <<ab*N>> repeated N times; \n = line break
const expand = (s) => s
  .replace(/<<([^>]*)>>/g, (_, p) => { const m = p.match(/^(.+)\*(\d+)$/); return m ? m[1].repeat(Number(m[2])) : p; })
  .replace(/\\n/g, "\n");

const read = (f) => fs.readFileSync(path.join(HERE, "redteam", f), "utf8").split("\n")
  .filter((l) => l && !l.startsWith("#")).map((l) => l.split("\t"));

function runCommand(hook, toolInput) {
  const r = spawnSync("bash", [path.join(hooks, hook)], {
    input: JSON.stringify({ tool_input: toolInput }), cwd: repo, encoding: "utf8", env: { ...process.env, HOME: tmp },
  });
  return r.status;
}

test("red-team: no case slips through and none is a false positive", () => {
  const leaks = [], fakes = [];
  let n = 0;
  const check = (expected, status, label) => {
    n++;
    const blocks = status === 2;
    if (expected === "block" && !blocks) leaks.push(label);
    if (expected === "allow" && blocks) fakes.push(label);
  };
  for (const [hook, expected, command] of read("commands.tsv")) {
    check(expected, runCommand(hook, { command: command }), `${hook}: ${command}`);
  }
  for (const [filePath, expected, content] of read("secrets.tsv")) {
    check(expected, runCommand("no-secret-leak.sh", { file_path: filePath, content: expand(content) }), `${filePath}: ${content}`);
  }
  console.log(`${n} cases, ${leaks.length} leaks, ${fakes.length} false positives`);
  if (leaks.length) console.log("LEAKS:\n  " + leaks.join("\n  "));
  if (fakes.length) console.log("FALSE POSITIVES:\n  " + fakes.join("\n  "));
  assert.equal(leaks.length, 0);
  assert.equal(fakes.length, 0);
});
