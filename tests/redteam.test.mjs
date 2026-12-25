import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const HOOKS = path.join(AQUI, "..", "hooks");

// Copy of the hooks with rm-safety in block mode, and an isolated HOME (the hook writes a log)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rt-"));
const hooks = path.join(tmp, "hooks");
fs.cpSync(HOOKS, hooks, { recursive: true });
fs.writeFileSync(path.join(hooks, "rm-safety.mode"), "block\n");
const repo = path.join(tmp, "repo");
fs.mkdirSync(repo);
spawnSync("git", ["init", "-q", "-b", "feat"], { cwd: repo });

// <<text>> literal, <<ab*N>> repeated N times; \n = line break
const expandir = (s) => s
  .replace(/<<([^>]*)>>/g, (_, p) => { const m = p.match(/^(.+)\*(\d+)$/); return m ? m[1].repeat(Number(m[2])) : p; })
  .replace(/\\n/g, "\n");

const leer = (f) => fs.readFileSync(path.join(AQUI, "redteam", f), "utf8").split("\n")
  .filter((l) => l && !l.startsWith("#")).map((l) => l.split("\t"));

function correr(hook, toolInput) {
  const r = spawnSync("bash", [path.join(hooks, hook)], {
    input: JSON.stringify({ tool_input: toolInput }), cwd: repo, encoding: "utf8", env: { ...process.env, HOME: tmp },
  });
  return r.status;
}

test("red-team: no case slips through and none is a false positive", () => {
  const fugas = [], falsos = [];
  let n = 0;
  const comprobar = (esperado, status, etiqueta) => {
    n++;
    const bloquea = status === 2;
    if (esperado === "block" && !bloquea) fugas.push(etiqueta);
    if (esperado === "allow" && bloquea) falsos.push(etiqueta);
  };
  for (const [hook, esperado, comando] of leer("comandos.tsv")) {
    comprobar(esperado, correr(hook, { command: comando }), `${hook}: ${comando}`);
  }
  for (const [ruta, esperado, contenido] of leer("secretos.tsv")) {
    comprobar(esperado, correr("no-secret-leak.sh", { file_path: ruta, content: expandir(contenido) }), `${ruta}: ${contenido}`);
  }
  console.log(`${n} cases, ${fugas.length} leaks, ${falsos.length} false positives`);
  if (fugas.length) console.log("LEAKS:\n  " + fugas.join("\n  "));
  if (falsos.length) console.log("FALSE POSITIVES:\n  " + falsos.join("\n  "));
  assert.equal(fugas.length, 0);
  assert.equal(falsos.length, 0);
});
