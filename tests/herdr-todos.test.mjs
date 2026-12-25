import { test } from "node:test";
import assert from "node:assert/strict";
import * as L from "../herdr-app/mods/my-issues/logic.js";

const D = 86400000;
const it = (o) => ({ id: o.id ?? "x", tipo: "auto", titulo: "t", repo: "web", etiquetas: [], creado: 1000, cerrado: null, ...o });

test("parseFilter: state, repo, labels, sort and free text", () => {
  const f = L.parseFilter('is:open repo:web label:pr-comentarios -label:manual sort:oldest login "a b"');
  assert.equal(f.state, "open");
  assert.deepEqual(f.repos, [{ v: "web", no: false }]);
  assert.deepEqual(f.labels, [{ v: "pr-comentarios", no: false }, { v: "manual", no: true }]);
  assert.equal(f.sorted, "oldest");
  assert.equal(f.text, "login a b");
});

test("parseFilter: quotes in values and invalid values ignored", () => {
  const f = L.parseFilter('repo:"my repo" is:other sort:odd');
  assert.equal(f.repos[0].v, "my repo");
  assert.equal(f.state, null);
  assert.equal(f.sorted, "newest");
});

test("applyFilter: tab, repo, negated label and sort", () => {
  const xs = [
    it({ id: "a", repo: "web", etiquetas: ["sin-push"], creado: 3 }),
    it({ id: "b", repo: "api", etiquetas: ["manual"], creado: 2 }),
    it({ id: "c", repo: "web", etiquetas: ["manual"], creado: 1 }),
    it({ id: "d", repo: "web", cerrado: 9, creado: 0 }),
  ];
  const ids = (q, def) => L.applyFilter(xs, L.parseFilter(q), def).map((x) => x.id);
  assert.deepEqual(ids(""), ["a", "b", "c"]);
  assert.deepEqual(ids("repo:web -label:manual"), ["a"]);
  assert.deepEqual(ids("sort:oldest"), ["c", "b", "a"]);
  assert.deepEqual(ids("", "closed"), ["d"]);
  assert.deepEqual(ids("is:closed"), ["d"]);
  assert.deepEqual(ids("-repo:web"), ["b"]);
  assert.deepEqual(ids("label:unpushed"), ["a"]);
  assert.deepEqual(ids("label:sin-push"), ["a"]);
});

test("fuzzyScore: substring, subsequence and no match", () => {
  assert.ok(L.fuzzyScore("web", "web-front") > L.fuzzyScore("web", "my-web"));
  assert.ok(L.fuzzyScore("wfr", "web-front") > 0);
  assert.equal(L.fuzzyScore("zzz", "web"), -1);
  assert.equal(L.fuzzyScore("", "web"), 0);
});

test("gitLabels: sin-commit, sin-push and olvidado", () => {
  const now = 100 * D;
  assert.deepEqual(L.gitLabels({ porcelain: " M a.js\n", unpushed: "", lastCommit: now, rama: "feature/X-1", now }), ["sin-commit"]);
  assert.deepEqual(L.gitLabels({ porcelain: "", unpushed: "abc123 something\n", lastCommit: now, rama: "feature/X-1", now }), ["sin-push"]);
  assert.deepEqual(L.gitLabels({ porcelain: "", unpushed: "", lastCommit: now - 4 * D, rama: "feature/X-1", now }), ["olvidado"]);
  assert.deepEqual(L.gitLabels({ porcelain: "", unpushed: "", lastCommit: now - 4 * D, rama: "main", now }), []);
  assert.deepEqual(L.gitLabels({ porcelain: "", unpushed: "", lastCommit: now - 2 * D, rama: "feature/X-1", now }), []);
});

test("evaluatePrs: others' comments, changes requested and failing CI", () => {
  const prs = [
    { number: 1, title: "A", headRefName: "feature/A-1", author: { login: "yo" }, createdAt: "2026-01-01T00:00:00Z", url: "u1", reviewDecision: "", statusCheckRollup: [{ conclusion: "SUCCESS" }], comments: [{ author: { login: "yo" } }, { author: { login: "bot[bot]" } }] },
    { number: 2, title: "B", headRefName: "b", author: { login: "yo" }, reviewDecision: "CHANGES_REQUESTED", statusCheckRollup: [{ conclusion: "FAILURE" }], comments: [] },
    { number: 3, title: "C", headRefName: "c", author: { login: "yo" }, reviewDecision: "", statusCheckRollup: [{ state: "ERROR" }], comments: [{ author: { login: "ana" } }] },
  ];
  const r = L.evaluatePrs(JSON.stringify(prs));
  assert.deepEqual(r.map((x) => [x.numero, x.etiquetas]), [[2, ["pr-comentarios", "ci-rojo"]], [3, ["pr-comentarios", "ci-rojo"]]]);
  assert.equal(r[0].creado, null);
  assert.deepEqual(L.evaluatePrs("not json"), []);
  assert.deepEqual(L.evaluatePrs(""), []);
});

test("reconcile: opens, updates, self-closes and reopens; leaves manual ones alone", () => {
  const man = L.newManual({ titulo: "Talk to Ana", repo: "web", etiquetas: ["Urgent"] }, 5);
  assert.deepEqual(man.etiquetas, ["manual", "urgent"]);
  let xs = L.reconcile([man], [{ id: "git:/a", titulo: "A", repo: "web", etiquetas: ["sin-push"] }], 10);
  assert.equal(xs.length, 2);
  assert.equal(xs.find((x) => x.id === "git:/a").creado, 10);
  xs = L.reconcile(xs, [{ id: "git:/a", titulo: "A", repo: "web", etiquetas: ["sin-push", "sin-commit"] }], 20);
  const a = xs.find((x) => x.id === "git:/a");
  assert.deepEqual(a.etiquetas, ["sin-push", "sin-commit"]);
  assert.equal(a.creado, 10);
  xs = L.reconcile(xs, [], 30);
  assert.equal(xs.find((x) => x.id === "git:/a").cerrado, 30);
  assert.equal(xs.find((x) => x.id === man.id).cerrado, null);
  xs = L.reconcile(xs, [{ id: "git:/a", titulo: "A", repo: "web", etiquetas: ["ci-rojo"] }], 40);
  assert.equal(xs.find((x) => x.id === "git:/a").cerrado, null);
  assert.equal(xs.find((x) => x.id === "git:/a").creado, 40);
});

test("reconcile: prunes automatic ones closed more than 30 days ago", () => {
  const old = it({ id: "v", cerrado: 1 });
  assert.equal(L.reconcile([old], [], 31 * D).length, 0);
});

test("close and storage: round trip, and broken JSON gives an empty list", () => {
  const m = L.newManual({ titulo: "x" }, 1);
  const closedItems = L.close([m], m.id, 99);
  assert.equal(closedItems[0].cerrado, 99);
  assert.deepEqual(L.parseStore(L.serialize(closedItems)), closedItems);
  assert.deepEqual(L.parseStore("{broken"), []);
  assert.deepEqual(L.parseStore(""), []);
});

test("ticket, repo, age and personal account", () => {
  assert.equal(L.ticketOf("feature/proj-211-something"), "PROJ-211");
  assert.equal(L.ticketOf("main"), null);
  assert.equal(L.repoName("/home/u/projects/web/.git"), "web");
  assert.equal(L.repoName("/srv/web.git"), "web");
  assert.equal(L.age(0), "");
  assert.equal(L.age(1000, 1000 + 3 * D), "3d");
  assert.equal(L.age(1000, 1000 + 90 * 60000), "1h");
  assert.equal(L.isPersonal("me · my-project"), true);
  assert.equal(L.isPersonal("web"), false);
});

test("severeVulnerabilities: adds critical and high; 0 if missing, corrupt or without summary", () => {
  assert.equal(L.severeVulnerabilities(JSON.stringify({ resumen: { critica: 1, alta: 2, media: 9 } })), 3);
  assert.equal(L.severeVulnerabilities(JSON.stringify({ resumen: { critica: 0, alta: 0, baja: 4 } })), 0);
  assert.equal(L.severeVulnerabilities(""), 0);
  assert.equal(L.severeVulnerabilities("{broken"), 0);
  assert.equal(L.severeVulnerabilities("null"), 0);
  assert.equal(L.severeVulnerabilities(JSON.stringify({ resumen: { critica: "x", alta: -1 } })), 0);
});

test("vulnerabilitiesTitle and the vulnerabilidad label among the automatic ones", () => {
  assert.equal(L.vulnerabilitiesTitle(3), "3 critical/high vulnerabilities");
  assert.equal(L.vulnerabilitiesTitle(1), "1 critical/high vulnerability");
  assert.ok(L.AUTO_LABELS.includes("vulnerabilidad"));
});

test("reconcile: the vulnerability item closes itself at 0 and reopens if they come back", () => {
  const det = { id: "vuln:/p", titulo: "2 critical/high vulnerabilities", etiquetas: ["vulnerabilidad"] };
  let items = L.reconcile([], [det], 1000);
  assert.equal(items[0].cerrado, null);
  items = L.reconcile(items, [{ ...det, titulo: "5 critical/high vulnerabilities" }], 2000);
  assert.equal(items[0].titulo, "5 critical/high vulnerabilities");
  items = L.reconcile(items, [], 3000);
  assert.equal(items[0].cerrado, 3000);
  items = L.reconcile(items, [det], 4000);
  assert.equal(items[0].cerrado, null);
});
