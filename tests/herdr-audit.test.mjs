import { test } from "node:test";
import assert from "node:assert/strict";
import * as L from "../herdr-app/mods/my-audit/logic.js";

const last = {
  version: 1, ts: "2026-11-19T10:00:00Z", proyecto: "web", rama: "main",
  herramientas: { "npm-audit": "ok", semgrep: "no-disponible", gitleaks: "error" },
  resumen: { critica: 1, alta: 2, media: 0, baja: 5 }, por_tipo: { dependencia: 6, codigo: 2, secreto: 0 },
  hallazgos: [
    { id: "b", severidad: "baja", titulo: "Zeta", fichero: "a.js", linea: 3 },
    { id: "a", severidad: "critica", titulo: "Alfa", paquete: "lodash", version: "4.17.15", arreglo: { version_fija: "4.17.21" } },
    { id: "c", severidad: "baja", titulo: "Beta" },
  ],
};

test("parseLatest: normalizes and tolerates missing, corrupt or odd types", () => {
  const u = L.parseLatest(JSON.stringify(last));
  assert.equal(u.proyecto, "web");
  assert.deepEqual(u.resumen, { critica: 1, alta: 2, media: 0, baja: 5 });
  assert.equal(L.parseLatest(""), null);
  assert.equal(L.parseLatest("{broken"), null);
  assert.equal(L.parseLatest("[]"), null);
  assert.equal(L.parseLatest(undefined), null);
  const odd = L.parseLatest(JSON.stringify({ resumen: { critica: "x", alta: -3 }, hallazgos: [1, null, { severidad: "alta" }] }));
  assert.deepEqual(odd.resumen, { critica: 0, alta: 0, media: 0, baja: 0 });
  assert.equal(odd.hallazgos.length, 1);
});

test("parseLatest: without resumen or por_tipo counts them from the findings", () => {
  const u = L.parseLatest(JSON.stringify({ hallazgos: last.hallazgos.map((h) => ({ ...h, tipo: "codigo" })) }));
  assert.deepEqual(u.resumen, { critica: 1, alta: 0, media: 0, baja: 2 });
  assert.equal(u.por_tipo.codigo, 3);
});

test("parseHistory: skips broken lines and computes total if missing", () => {
  const t = [
    JSON.stringify({ ts: "1", resumen: { critica: 1, alta: 1 }, total: 9 }),
    "garbage",
    "",
    JSON.stringify({ ts: "2", resumen: { critica: 1, alta: 1, baja: 2 } }),
    "[1]",
  ].join("\n");
  const h = L.parseHistory(t);
  assert.equal(h.length, 2);
  assert.equal(h[0].total, 9);
  assert.equal(h[1].total, 4);
  assert.deepEqual(L.parseHistory(undefined), []);
});

test("sortFindings: by severity then title, without mutating", () => {
  const o = L.sortFindings(last.hallazgos);
  assert.deepEqual(o.map((h) => h.id), ["a", "c", "b"]);
  assert.equal(last.hallazgos[0].id, "b");
});

test("barWidth: proportional, at least 3 px if there is a value, 0 otherwise", () => {
  assert.equal(L.barWidth(5, 10, 100), 50);
  assert.equal(L.barWidth(10, 10, 100), 100);
  assert.equal(L.barWidth(1, 1000, 100), 3);
  assert.equal(L.barWidth(0, 10, 100), 0);
  assert.equal(L.barWidth(3, 0, 100), 0);
});

test("stackedSegments: critical on top, no empty gaps and at least 2 px", () => {
  const s = L.stackedSegments({ critica: 1, alta: 0, media: 10, baja: 1 }, 20, 40);
  assert.deepEqual(s.map((x) => x.sev), ["critica", "media", "baja"]);
  assert.deepEqual(s.map((x) => x.height), [2, 20, 2]);
});

test("lastRuns and trend", () => {
  const hs = Array.from({ length: 15 }, (_, i) => ({ total: i }));
  assert.equal(L.lastRuns(hs).length, 12);
  assert.equal(L.lastRuns(hs)[0].total, 3);
  assert.deepEqual(L.trend([{ total: 3 }, { total: 5 }]), { delta: 2, arrow: "↑" });
  assert.deepEqual(L.trend([{ total: 5 }, { total: 1 }]), { delta: -4, arrow: "↓" });
  assert.equal(L.trend([{ total: 5 }, { total: 5 }]).arrow, "=");
  assert.equal(L.trend([{ total: 5 }]), null);
});

test("toolsByStatus, findingPlace and findingFix", () => {
  assert.deepEqual(L.toolsByStatus(last.herramientas), { ok: ["npm-audit"], unavailable: ["semgrep"], error: ["gitleaks"] });
  assert.equal(L.findingPlace(last.hallazgos[1]), "lodash@4.17.15");
  assert.equal(L.findingPlace(last.hallazgos[0]), "a.js:3");
  assert.equal(L.findingPlace({}), "");
  assert.equal(L.findingFix(last.hallazgos[1]), "update to 4.17.21");
  assert.equal(L.findingFix({ arreglo: { descripcion: "remove" } }), "remove");
  assert.equal(L.findingFix({}), "");
});

test("fixCommand: only safe ids (no line breaks)", () => {
  assert.equal(L.fixCommand("npm-audit:GHSA-1234"), "/audit fix npm-audit:GHSA-1234");
  assert.equal(L.fixCommand("a\nrm -rf"), null);
  assert.equal(L.fixCommand("a b"), null);
  assert.equal(L.fixCommand(undefined), null);
});

test("shortDate: dd/mm hh:mm format and empty if not a date", () => {
  assert.match(L.shortDate("2026-11-19T10:00:00Z"), /^\d\d\/\d\d \d\d:\d\d$/);
  assert.equal(L.shortDate("nothing"), "");
  assert.equal(L.shortDate(null), "");
});

test("discarded findings: last in the list, out of the counts and with their reason", () => {
  const discarded = { id: "d", severidad: "critica", tipo: "codigo", titulo: "Eval", descartado: { motivo: "only tests", lugares: ["a.js:1", "b.js:2"] } };
  assert.deepEqual(L.sortFindings([discarded, ...last.hallazgos]).map((h) => h.id), ["a", "c", "b", "d"]);
  const u = L.parseLatest(JSON.stringify({ hallazgos: [discarded] }));
  assert.equal(u.resumen.critica, 0);
  assert.equal(u.por_tipo.codigo, 0);
  assert.equal(L.findingNote(discarded), "discarded: only tests (a.js:1, b.js:2)");
  assert.equal(L.findingNote(last.hallazgos[1]), "fix: update to 4.17.21");
  assert.equal(L.findingNote({}), "");
  assert.equal(L.findingNote({ descartado: true }), "discarded");
  assert.equal(L.findingNote({ descartado: { motivo: "x", lugares: "a.js:1" } }), "discarded: x");
});
