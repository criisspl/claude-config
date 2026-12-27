import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, "..", "skills", "audit", "audit.sh");
const FIX = path.join(HERE, "fixtures", "audit");
const NO_VALUE = "test-secret-value-do-not-copy";

// Temporary project + folder of fake scanners. `tools` maps name -> output file.
function scenario(tools, { gitleaksText } = {}) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "audit-")));
  const proj = path.join(base, "proyecto");
  const bin = path.join(base, "bin");
  fs.mkdirSync(proj);
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(proj, "package.json"), '{"name":"demo"}\n');
  fs.writeFileSync(path.join(proj, "package-lock.json"), '{"packages":{"node_modules/lodash":{"version":"4.17.15"},"node_modules/minimist":{"version":"1.2.0"}}}\n');
  for (const [name, output] of Object.entries(tools)) {
    const f = path.join(bin, name);
    // like the real scanners, they exit with 1 when there are findings
    fs.writeFileSync(f, `#!/bin/sh\ncat '${output}'\nexit 1\n`);
    fs.chmodSync(f, 0o755);
  }
  if (gitleaksText) fs.writeFileSync(path.join(base, "gl.json"), gitleaksText);
  return { base, proj, bin };
}

const runCommand = ({ proj, bin }, ...args) =>
  spawnSync("/bin/bash", [SCRIPT, ...args], {
    cwd: proj,
    encoding: "utf8",
    env: { PATH: `${bin}:/usr/bin:/bin`, HOME: proj },
  });

const read = (proj, f) => fs.readFileSync(path.join(proj, ".claude", "auditoria", f), "utf8");
const last = (proj) => JSON.parse(read(proj, "ultima.json"));
const all = () => ({
  npm: path.join(FIX, "npm-audit.json"),
  osv: path.join(FIX, "osv-scanner.json"),
  semgrep: path.join(FIX, "semgrep.json"),
  gitleaks: path.join(FIX, "gitleaks.json"),
});
const fakes = (f) => ({ npm: f.npm, "osv-scanner": f.osv, semgrep: f.semgrep, gitleaks: f.gitleaks });

test("contract: fields, herramientas, resumen and por_tipo", () => {
  const e = scenario(fakes(all()));
  const r = runCommand(e);
  assert.equal(r.status, 0, r.stderr);
  const u = last(e.proj);
  assert.equal(u.version, 1);
  assert.match(u.ts, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  assert.equal(u.proyecto, "proyecto");
  assert.equal(typeof u.rama, "string");
  assert.deepEqual(Object.keys(u.herramientas), ["npm-audit", "osv-scanner", "semgrep", "gitleaks"]);
  assert.deepEqual(Object.values(u.herramientas), ["ok", "ok", "ok", "ok"]);
  assert.deepEqual(Object.keys(u.resumen), ["critica", "alta", "media", "baja"]);
  assert.deepEqual(Object.keys(u.por_tipo), ["dependencia", "codigo", "secreto"]);
  for (const h of u.hallazgos) {
    assert.deepEqual(
      Object.keys(h).sort(),
      ["arreglo", "fichero", "herramienta", "id", "linea", "paquete", "severidad", "tipo", "titulo", "url", "version"],
    );
    assert.match(h.id, /^[0-9a-f]{10}$/);
    assert.ok(["critica", "alta", "media", "baja"].includes(h.severidad));
    assert.ok(["dependencia", "codigo", "secreto"].includes(h.tipo));
  }
  const ids = u.hallazgos.map((h) => h.id);
  assert.equal(new Set(ids).size, ids.length, "unique ids");
});

test("normalization of severity, type and fix", () => {
  const e = scenario(fakes(all()));
  runCommand(e);
  const u = last(e.proj);
  const byKey = (pred) => u.hallazgos.find(pred);
  const minimist = byKey((h) => h.paquete === "minimist");
  assert.equal(minimist.severidad, "critica");
  assert.equal(minimist.version, "1.2.0");
  assert.equal(byKey((h) => h.paquete === "qs").severidad, "media");
  const lodash = byKey((h) => h.paquete === "lodash" && h.titulo.startsWith("Command"));
  assert.equal(lodash.severidad, "alta");
  assert.deepEqual(lodash.arreglo, { descripcion: "Upgrade lodash to 4.17.21", version_fija: "4.17.21" });
  const xss = byKey((h) => h.fichero === "src/App.jsx");
  assert.equal(xss.tipo, "codigo");
  assert.equal(xss.severidad, "alta");
  assert.equal(xss.linea, 12);
  assert.equal(xss.titulo, "Using dangerouslySetInnerHTML with unsanitized data allows XSS.");
  assert.equal(byKey((h) => h.fichero === "src/util.js").severidad, "media");
  const sec = byKey((h) => h.tipo === "secreto");
  assert.equal(sec.severidad, "critica");
  assert.equal(sec.fichero, "src/config.js");
  assert.equal(sec.linea, 7);
  assert.deepEqual(u.por_tipo, { dependencia: 4, codigo: 2, secreto: 1 });
  assert.deepEqual(u.resumen, { critica: 2, alta: 2, media: 2, baja: 1 });
});

test("deduplicates the same package and advisory between npm audit and osv-scanner", () => {
  const e = scenario(fakes(all()));
  runCommand(e);
  const u = last(e.proj);
  const lodashHigh = u.hallazgos.filter((h) => h.paquete === "lodash" && h.titulo.startsWith("Command"));
  assert.equal(lodashHigh.length, 1);
  assert.equal(lodashHigh[0].herramienta, "npm-audit");
  // lodash's other advisory (osv only) is kept
  const redos = u.hallazgos.filter((h) => h.paquete === "lodash" && h.titulo.startsWith("ReDoS"));
  assert.equal(redos.length, 1);
  assert.equal(redos[0].severidad, "baja");
  assert.equal(redos[0].herramienta, "osv-scanner");
});

test("missing scanner: no-disponible and carries on", () => {
  const f = all();
  const e = scenario({ npm: f.npm });
  const r = runCommand(e);
  assert.equal(r.status, 0, r.stderr);
  const u = last(e.proj);
  assert.equal(u.herramientas["npm-audit"], "ok");
  assert.equal(u.herramientas.semgrep, "no-disponible");
  assert.equal(u.herramientas.gitleaks, "no-disponible");
  assert.equal(u.herramientas["osv-scanner"], "no-disponible");
  assert.equal(u.por_tipo.codigo, 0);
});

test("invalid output from a scanner: error and carries on", () => {
  const e = scenario({ semgrep: path.join(FIX, "gitleaks-empty.json") });
  runCommand(e);
  assert.equal(last(e.proj).herramientas.semgrep, "error");
});

test("no secret value reaches ultima.json, the history or .gitignore", () => {
  // unredacted gitleaks on purpose: the script must not copy Secret or Match
  const raw = JSON.stringify([
    { RuleID: "generic-api-key", Description: "Detected a Generic API Key", File: "src/config.js", StartLine: 7, Secret: NO_VALUE, Match: `password = ${NO_VALUE}`, Fingerprint: NO_VALUE },
  ]);
  const e = scenario({}, { gitleaksText: raw });
  const f = path.join(e.bin, "gitleaks");
  fs.writeFileSync(f, `#!/bin/sh\ncat '${path.join(e.base, "gl.json")}'\nexit 1\n`);
  fs.chmodSync(f, 0o755);
  const r = runCommand(e);
  assert.equal(r.status, 0, r.stderr);
  for (const file of ["ultima.json", "historial.jsonl"]) assert.ok(!read(e.proj, file).includes(NO_VALUE), file);
  assert.ok(!fs.readFileSync(path.join(e.proj, ".gitignore"), "utf8").includes(NO_VALUE));
  assert.ok(!(r.stdout + r.stderr).includes(NO_VALUE));
  assert.equal(last(e.proj).por_tipo.secreto, 1);
  // and nothing shows up with the redacted fixture either
  const e2 = scenario(fakes(all()));
  runCommand(e2);
  assert.ok(!read(e2.proj, "ultima.json").includes("REDACTED"));
});

test("empty gitleaks: no secret findings", () => {
  const e = scenario({ gitleaks: path.join(FIX, "gitleaks-empty.json") });
  runCommand(e);
  const u = last(e.proj);
  assert.equal(u.herramientas.gitleaks, "ok");
  assert.equal(u.por_tipo.secreto, 0);
});

test("history: one line per run with ts, resumen and total", () => {
  const e = scenario(fakes(all()));
  runCommand(e);
  runCommand(e);
  const lines = read(e.proj, "historial.jsonl").trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.length, 2);
  assert.deepEqual(Object.keys(lines[0]), ["ts", "resumen", "total"]);
  assert.equal(lines[0].total, 7);
  assert.deepEqual(lines[1].resumen, last(e.proj).resumen);
});

test(".gitignore: adds .claude/auditoria/ only once and keeps what is there", () => {
  const e = scenario({});
  fs.writeFileSync(path.join(e.proj, ".gitignore"), "node_modules"); // no trailing newline
  runCommand(e);
  runCommand(e);
  assert.equal(fs.readFileSync(path.join(e.proj, ".gitignore"), "utf8"), "node_modules\n.claude/auditoria/\n");
  const e2 = scenario({});
  fs.writeFileSync(path.join(e2.proj, ".gitignore"), "/.claude/auditoria\n");
  runCommand(e2);
  assert.equal(fs.readFileSync(path.join(e2.proj, ".gitignore"), "utf8"), "/.claude/auditoria\n");
});

test("--ci: fails with new criticals, passes if they were already there and fails if another appears", () => {
  const e = scenario(fakes(all()));
  const first = runCommand(e, "--ci");
  assert.equal(first.status, 1, "first run: every critical is new");
  assert.match(first.stderr, /New criticals/);
  const second = runCommand(e, "--ci");
  assert.equal(second.status, 0, "same criticals: they are not new");
  // a new critical appears (we remove one from the previous result, as if it had not been there)
  const p = path.join(e.proj, ".claude", "auditoria", "ultima.json");
  const u = JSON.parse(fs.readFileSync(p, "utf8"));
  u.hallazgos = u.hallazgos.filter((h) => h.paquete !== "minimist");
  fs.writeFileSync(p, JSON.stringify(u));
  assert.equal(runCommand(e, "--ci").status, 1);
  // without --ci it never fails because of criticals
  assert.equal(runCommand(e).status, 0);
});

test("--ci without criticals: exits 0", () => {
  // fake npm: without it the real npm runs and its network audit finds real criticals
  const e = scenario({ npm: path.join(FIX, "npm-audit-empty.json"), semgrep: path.join(FIX, "semgrep.json") });
  assert.equal(runCommand(e, "--ci").status, 0);
});

test("unknown argument: exits with 2", () => {
  const e = scenario({});
  assert.equal(runCommand(e, "--nope").status, 2);
});

// Project where semgrep reports an XSS in src/App.jsx (high) that src/clean.js stops
function discardable() {
  const e = scenario({ npm: path.join(FIX, "npm-audit-empty.json"), semgrep: path.join(FIX, "semgrep.json"), gitleaks: path.join(FIX, "gitleaks.json") });
  fs.mkdirSync(path.join(e.proj, "src"));
  fs.writeFileSync(path.join(e.proj, "src", "App.jsx"), "app\n");
  fs.writeFileSync(path.join(e.proj, "src", "clean.js"), "clean\n");
  fs.writeFileSync(path.join(e.proj, "src", "setup.js"), "setup\n");
  assert.equal(runCommand(e).status, 0);
  const id = last(e.proj).hallazgos.find((h) => h.fichero === "src/App.jsx").id;
  return { e, id };
}
const find = (e, id) => last(e.proj).hallazgos.find((h) => h.id === id);

test("--discard: marks the finding, takes it out of the counts, the history and the alert", () => {
  const { e, id } = discardable();
  const before = last(e.proj);
  const r = runCommand(e, "--discard", id, "DOMPurify runs first", "src/clean.js:1", "src/setup.js:1");
  assert.equal(r.status, 0, r.stderr);
  const u = last(e.proj);
  assert.equal(u.hallazgos.length, before.hallazgos.length, "it stays in the list");
  const { huella, ...rest } = find(e, id).descartado;
  assert.deepEqual(rest, { motivo: "DOMPurify runs first", lugares: ["src/clean.js:1", "src/setup.js:1"] });
  assert.match(huella, /^[0-9a-f]{40}$/);
  assert.equal(u.resumen.alta, before.resumen.alta - 1);
  assert.equal(u.por_tipo.codigo, before.por_tipo.codigo - 1);
  const lines = read(e.proj, "historial.jsonl").trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.length, 1, "it corrects the last line, it does not add another");
  assert.deepEqual(lines[0], { ts: u.ts, resumen: u.resumen, total: before.hallazgos.length - 1 });
  const alert = JSON.parse(fs.readFileSync(path.join(e.proj, ".local/state/avisos/auditoria-proyecto.json"), "utf8"));
  assert.match(alert.msg, /1 critical and 0 high/);
});

test("--discard: survives the next audit only while every file involved stays the same", () => {
  for (const changed of ["App.jsx", "clean.js", "setup.js"]) {
    const { e, id } = discardable();
    runCommand(e, "--discard", id, "DOMPurify runs first", "src/clean.js:1", "src/setup.js:1");
    runCommand(e);
    assert.ok(find(e, id).descartado, "nothing changed");
    assert.equal(last(e.proj).resumen.alta, 0);
    fs.writeFileSync(path.join(e.proj, "src", changed), "changed\n");
    runCommand(e);
    assert.equal(find(e, id).descartado, undefined, `${changed} changed`);
    assert.equal(last(e.proj).resumen.alta, 1);
  }
});

test("--discard: rejects secrets, unknown ids, places that do not exist and missing arguments", () => {
  const { e, id } = discardable();
  const before = read(e.proj, "ultima.json");
  const secret = last(e.proj).hallazgos.find((h) => h.tipo === "secreto").id;
  for (const args of [
    [secret, "x", "src/clean.js:1"],
    ["0000000000", "x", "src/clean.js:1"],
    [id, "x", "src/nope.js:1"],
    [id, "x", "src/clean.js:1", "src/nope.js:1"],
    [id, "x", "src/clean.js"],
    [id, "x", "src/clean.js:99"],
    [id, "", "src/clean.js:1"],
    [id, "x"],
    [id],
  ]) assert.equal(runCommand(e, "--discard", ...args).status, 2, args.join(" "));
  assert.equal(read(e.proj, "ultima.json"), before);
});

test("--ci: a discarded critical is not new, but it fails if it is reopened", () => {
  const { e } = discardable();
  const p = path.join(e.proj, ".claude", "auditoria", "ultima.json");
  // semgrep never gives criticals: mark the secret by hand with the real hash of its files
  fs.writeFileSync(path.join(e.proj, "src", "config.js"), "config\n");
  const id = last(e.proj).hallazgos.find((h) => h.severidad === "critica").id;
  const files = ["src/config.js", "src/clean.js"];
  const sums = spawnSync("sha1sum", ["--", ...files], { cwd: e.proj, encoding: "utf8" }).stdout;
  const huella = spawnSync("sha1sum", { input: sums, encoding: "utf8" }).stdout.slice(0, 40);
  const u = last(e.proj);
  u.hallazgos.find((h) => h.id === id).descartado = { motivo: "x", lugares: ["src/clean.js:1"], huella };
  fs.writeFileSync(p, JSON.stringify(u));
  assert.equal(runCommand(e, "--ci").status, 0, "still discarded");
  assert.ok(find(e, id).descartado);
  fs.writeFileSync(path.join(e.proj, "src", "clean.js"), "changed\n");
  assert.equal(runCommand(e, "--ci").status, 1, "reopened");
});
