import { test } from "node:test";
import assert from "node:assert/strict";
import * as L from "../herdr-app/mods/mi-issues/logica.js";

const D = 86400000;
const it = (o) => ({ id: o.id ?? "x", tipo: "auto", titulo: "t", repo: "web", etiquetas: [], creado: 1000, cerrado: null, ...o });

test("parseFiltro: state, repo, labels, sort and free text", () => {
  const f = L.parseFiltro('is:open repo:web label:pr-comentarios -label:manual sort:oldest login "a b"');
  assert.equal(f.estado, "open");
  assert.deepEqual(f.repos, [{ v: "web", no: false }]);
  assert.deepEqual(f.labels, [{ v: "pr-comentarios", no: false }, { v: "manual", no: true }]);
  assert.equal(f.orden, "oldest");
  assert.equal(f.texto, "login a b");
});

test("parseFiltro: quotes in values and invalid values ignored", () => {
  const f = L.parseFiltro('repo:"my repo" is:other sort:odd');
  assert.equal(f.repos[0].v, "my repo");
  assert.equal(f.estado, null);
  assert.equal(f.orden, "newest");
});

test("aplicarFiltro: tab, repo, negated label and sort", () => {
  const xs = [
    it({ id: "a", repo: "web", etiquetas: ["sin-push"], creado: 3 }),
    it({ id: "b", repo: "api", etiquetas: ["manual"], creado: 2 }),
    it({ id: "c", repo: "web", etiquetas: ["manual"], creado: 1 }),
    it({ id: "d", repo: "web", cerrado: 9, creado: 0 }),
  ];
  const ids = (q, def) => L.aplicarFiltro(xs, L.parseFiltro(q), def).map((x) => x.id);
  assert.deepEqual(ids(""), ["a", "b", "c"]);
  assert.deepEqual(ids("repo:web -label:manual"), ["a"]);
  assert.deepEqual(ids("sort:oldest"), ["c", "b", "a"]);
  assert.deepEqual(ids("", "closed"), ["d"]);
  assert.deepEqual(ids("is:closed"), ["d"]);
  assert.deepEqual(ids("-repo:web"), ["b"]);
  assert.deepEqual(ids("label:unpushed"), ["a"]);
  assert.deepEqual(ids("label:sin-push"), ["a"]);
});

test("puntuar: substring, subsequence and no match", () => {
  assert.ok(L.puntuar("web", "web-front") > L.puntuar("web", "my-web"));
  assert.ok(L.puntuar("wfr", "web-front") > 0);
  assert.equal(L.puntuar("zzz", "web"), -1);
  assert.equal(L.puntuar("", "web"), 0);
});

test("etiquetasGit: sin-commit, sin-push and olvidado", () => {
  const ahora = 100 * D;
  assert.deepEqual(L.etiquetasGit({ porcelain: " M a.js\n", sinPush: "", ultimoCommit: ahora, rama: "feature/X-1", ahora }), ["sin-commit"]);
  assert.deepEqual(L.etiquetasGit({ porcelain: "", sinPush: "abc123 something\n", ultimoCommit: ahora, rama: "feature/X-1", ahora }), ["sin-push"]);
  assert.deepEqual(L.etiquetasGit({ porcelain: "", sinPush: "", ultimoCommit: ahora - 4 * D, rama: "feature/X-1", ahora }), ["olvidado"]);
  assert.deepEqual(L.etiquetasGit({ porcelain: "", sinPush: "", ultimoCommit: ahora - 4 * D, rama: "main", ahora }), []);
  assert.deepEqual(L.etiquetasGit({ porcelain: "", sinPush: "", ultimoCommit: ahora - 2 * D, rama: "feature/X-1", ahora }), []);
});

test("evaluarPrs: others' comments, changes requested and failing CI", () => {
  const prs = [
    { number: 1, title: "A", headRefName: "feature/A-1", author: { login: "yo" }, createdAt: "2026-01-01T00:00:00Z", url: "u1", reviewDecision: "", statusCheckRollup: [{ conclusion: "SUCCESS" }], comments: [{ author: { login: "yo" } }, { author: { login: "bot[bot]" } }] },
    { number: 2, title: "B", headRefName: "b", author: { login: "yo" }, reviewDecision: "CHANGES_REQUESTED", statusCheckRollup: [{ conclusion: "FAILURE" }], comments: [] },
    { number: 3, title: "C", headRefName: "c", author: { login: "yo" }, reviewDecision: "", statusCheckRollup: [{ state: "ERROR" }], comments: [{ author: { login: "ana" } }] },
  ];
  const r = L.evaluarPrs(JSON.stringify(prs));
  assert.deepEqual(r.map((x) => [x.numero, x.etiquetas]), [[2, ["pr-comentarios", "ci-rojo"]], [3, ["pr-comentarios", "ci-rojo"]]]);
  assert.equal(r[0].creado, null);
  assert.deepEqual(L.evaluarPrs("not json"), []);
  assert.deepEqual(L.evaluarPrs(""), []);
});

test("reconciliar: opens, updates, self-closes and reopens; leaves manual ones alone", () => {
  const man = L.nuevoManual({ titulo: "Talk to Ana", repo: "web", etiquetas: ["Urgent"] }, 5);
  assert.deepEqual(man.etiquetas, ["manual", "urgent"]);
  let xs = L.reconciliar([man], [{ id: "git:/a", titulo: "A", repo: "web", etiquetas: ["sin-push"] }], 10);
  assert.equal(xs.length, 2);
  assert.equal(xs.find((x) => x.id === "git:/a").creado, 10);
  xs = L.reconciliar(xs, [{ id: "git:/a", titulo: "A", repo: "web", etiquetas: ["sin-push", "sin-commit"] }], 20);
  const a = xs.find((x) => x.id === "git:/a");
  assert.deepEqual(a.etiquetas, ["sin-push", "sin-commit"]);
  assert.equal(a.creado, 10);
  xs = L.reconciliar(xs, [], 30);
  assert.equal(xs.find((x) => x.id === "git:/a").cerrado, 30);
  assert.equal(xs.find((x) => x.id === man.id).cerrado, null);
  xs = L.reconciliar(xs, [{ id: "git:/a", titulo: "A", repo: "web", etiquetas: ["ci-rojo"] }], 40);
  assert.equal(xs.find((x) => x.id === "git:/a").cerrado, null);
  assert.equal(xs.find((x) => x.id === "git:/a").creado, 40);
});

test("reconciliar: prunes automatic ones closed more than 30 days ago", () => {
  const viejo = it({ id: "v", cerrado: 1 });
  assert.equal(L.reconciliar([viejo], [], 31 * D).length, 0);
});

test("cerrar and storage: round trip, and broken JSON gives an empty list", () => {
  const m = L.nuevoManual({ titulo: "x" }, 1);
  const cerrados = L.cerrar([m], m.id, 99);
  assert.equal(cerrados[0].cerrado, 99);
  assert.deepEqual(L.leerAlmacen(L.serializar(cerrados)), cerrados);
  assert.deepEqual(L.leerAlmacen("{broken"), []);
  assert.deepEqual(L.leerAlmacen(""), []);
});

test("ticket, repo, age and personal account", () => {
  assert.equal(L.ticketDe("feature/proj-211-something"), "PROJ-211");
  assert.equal(L.ticketDe("main"), null);
  assert.equal(L.nombreRepo("/home/u/projects/web/.git"), "web");
  assert.equal(L.nombreRepo("/srv/web.git"), "web");
  assert.equal(L.antiguedad(0), "");
  assert.equal(L.antiguedad(1000, 1000 + 3 * D), "3d");
  assert.equal(L.antiguedad(1000, 1000 + 90 * 60000), "1h");
  assert.equal(L.esPersonal("me · my-project"), true);
  assert.equal(L.esPersonal("web"), false);
});

test("vulnerabilidadesGraves: adds critical and high; 0 if missing, corrupt or without summary", () => {
  assert.equal(L.vulnerabilidadesGraves(JSON.stringify({ resumen: { critica: 1, alta: 2, media: 9 } })), 3);
  assert.equal(L.vulnerabilidadesGraves(JSON.stringify({ resumen: { critica: 0, alta: 0, baja: 4 } })), 0);
  assert.equal(L.vulnerabilidadesGraves(""), 0);
  assert.equal(L.vulnerabilidadesGraves("{broken"), 0);
  assert.equal(L.vulnerabilidadesGraves("null"), 0);
  assert.equal(L.vulnerabilidadesGraves(JSON.stringify({ resumen: { critica: "x", alta: -1 } })), 0);
});

test("tituloVulnerabilidades and the vulnerabilidad label among the automatic ones", () => {
  assert.equal(L.tituloVulnerabilidades(3), "3 critical/high vulnerabilities");
  assert.equal(L.tituloVulnerabilidades(1), "1 critical/high vulnerability");
  assert.ok(L.ETIQUETAS_AUTO.includes("vulnerabilidad"));
});

test("reconciliar: the vulnerability item closes itself at 0 and reopens if they come back", () => {
  const det = { id: "vuln:/p", titulo: "2 critical/high vulnerabilities", etiquetas: ["vulnerabilidad"] };
  let items = L.reconciliar([], [det], 1000);
  assert.equal(items[0].cerrado, null);
  items = L.reconciliar(items, [{ ...det, titulo: "5 critical/high vulnerabilities" }], 2000);
  assert.equal(items[0].titulo, "5 critical/high vulnerabilities");
  items = L.reconciliar(items, [], 3000);
  assert.equal(items[0].cerrado, 3000);
  items = L.reconciliar(items, [det], 4000);
  assert.equal(items[0].cerrado, null);
});
