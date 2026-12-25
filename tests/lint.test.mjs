import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { lint } from "./lint.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Minimal repo in a temporary folder: `ficheros` is { path: content }. */
function repo(ficheros) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lint-"));
  for (const [rel, texto] of Object.entries(ficheros)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), texto);
  }
  return dir;
}
const pack = (requiere = []) => JSON.stringify({ nombre: "a", descripcion: "x", detecta: [{ npm: "a" }], requiere });

test("the real repo passes the lint", () => {
  assert.deepEqual(lint(REPO), []);
});

test("mentioned skill that does not exist", () => {
  const dir = repo({ "packs/a/pack.json": pack(), "packs/a/claude.md": "Use the skill `ghost`." });
  assert.match(lint(dir).join("\n"), /ghost/);
});

test("mentioned skill that does exist: global, from the pack or from a requirement", () => {
  const dir = repo({
    "skills/global/SKILL.md": "x",
    "packs/a/pack.json": pack(["b"]),
    "packs/a/claude.md": "Use `/global`, the skill `own` and `/foreign`.",
    "packs/a/skills/own/SKILL.md": "x",
    "packs/b/pack.json": pack(),
    "packs/b/skills/foreign/SKILL.md": "x",
  });
  assert.deepEqual(lint(dir), []);
});

test("skill from a pack the pack does not require", () => {
  const dir = repo({
    "packs/a/pack.json": pack(),
    "packs/a/claude.md": "Use `/foreign`.",
    "packs/b/pack.json": pack(),
    "packs/b/skills/foreign/SKILL.md": "x",
  });
  assert.match(lint(dir).join("\n"), /foreign/);
});

test("relative link broken or outside the pack", () => {
  const dir = repo({
    "packs/a/pack.json": pack(),
    "packs/a/claude.md": "[broken](nothing.md) [outside](../b/pack.json) [ok](other.md) [web](https://x.es) [anchor](#a)",
    "packs/a/other.md": "x",
    "packs/b/pack.json": pack(),
  });
  const salida = lint(dir);
  assert.equal(salida.length, 2);
  assert.match(salida.join("\n"), /nothing\.md/);
  assert.match(salida.join("\n"), /\.\.\/b\/pack\.json/);
});

test("hook that uses an optional tool without command -v", () => {
  const dir = repo({
    "hooks/bad.sh": "#!/bin/bash\n# node in a comment\nexec python3 -c 'x'\n",
    "hooks/good.sh": "#!/bin/bash\ncommand -v python3 >/dev/null || exit 0\npython3 -c 'x'\n",
  });
  const salida = lint(dir);
  assert.equal(salida.length, 1);
  assert.match(salida[0], /bad\.sh.*python3/);
});
