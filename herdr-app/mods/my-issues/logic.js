// Pure logic of my-todos (no Herdr API): filters, labels and reconciliation.
// Tested by tests/herdr-todos.test.mjs.

export const DAYS3 = 3 * 86400000;
export const BASE_BRANCHES = ["main", "master", "develop", "dev", "trunk"];
export const AUTO_LABELS = ["agente-esperando", "sin-commit", "sin-push", "pr-comentarios", "ci-rojo", "olvidado", "vulnerabilidad"];
// The labels above are saved in pendientes.json: they are only translated on screen, and both names work in `label:` filters.
export const LABEL_NAMES = { "agente-esperando": "agent-waiting", "sin-commit": "uncommitted", "sin-push": "unpushed", "pr-comentarios": "pr-comments", "ci-rojo": "ci-failing", olvidado: "stale", vulnerabilidad: "vulnerability" };
export const labelName = (e) => LABEL_NAMES[e] ?? e;

// Personal account space: cw names it «me · …» (and ~/.bashrc activates the account by that prefix).
export const isPersonal = (name) => /^me\s*·\s*/i.test(name ?? "");

export const ticketOf = (branch) => /[A-Za-z][A-Za-z0-9]*-\d+/.exec(branch ?? "")?.[0]?.toUpperCase() ?? null;

// Repo from --git-common-dir (as my-spaces does).
export function repoName(common) {
  const c = (common ?? "").trim().replace(/\/+$/, "");
  const base = (p) => p.split("/").pop();
  return c.endsWith("/.git") ? base(c.slice(0, -5)) : base(c).replace(/\.git$/, "");
}

export function age(ts, now = Date.now()) {
  if (!ts) return "";
  const m = Math.floor(Math.max(0, now - ts) / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

// Fuzzy score: -1 if it doesn't match; higher = better (prefix and consecutive letters score more).
export function fuzzyScore(query, text) {
  const q = (query ?? "").toLowerCase().trim();
  if (!q) return 0;
  const t = (text ?? "").toLowerCase();
  const i = t.indexOf(q);
  if (i >= 0) return 100 - Math.min(i, 50) + (i === 0 ? 20 : 0);
  let pos = 0, score = 0, streak = 0;
  for (const ch of q) {
    if (ch === " ") continue;
    const j = t.indexOf(ch, pos);
    if (j < 0) return -1;
    streak = j === pos ? streak + 1 : 0;
    score += 1 + streak;
    pos = j + 1;
  }
  return score;
}

// "is:open repo:web -label:manual sort:oldest free text" → parts. Accepts quotes: repo:"my repo".
export function tokenize(q) {
  const out = [];
  const re = /(-?[a-z]+:)?(?:"([^"]*)"|(\S+))/gi;
  let m;
  while ((m = re.exec(q ?? ""))) out.push({ password: m[1] ? m[1].toLowerCase() : "", value: m[2] ?? m[3] ?? "" });
  return out;
}

export function parseFilter(q) {
  const f = { state: null, repos: [], labels: [], sorted: "newest", text: "" };
  const free = [];
  for (const { password, value } of tokenize(q)) {
    const v = value.toLowerCase();
    if (password === "is:") {
      if (v === "open" || v === "closed") f.state = v;
    } else if (password === "repo:" || password === "-repo:") f.repos.push({ v, no: password[0] === "-" });
    else if (password === "label:" || password === "-label:") f.labels.push({ v, no: password[0] === "-" });
    else if (password === "sort:") {
      if (v === "oldest" || v === "newest") f.sorted = v;
    } else free.push(password ? password + value : value);
  }
  f.text = free.join(" ");
  return f;
}

// Does the query carry any GitHub-style filter? (to know whether to filter to-dos or search everything)
export const hasFilters = (q) => tokenize(q).some((t) => t.password);

export function applyFilter(items, f, defaultState = "open") {
  const state = f.state ?? defaultState;
  const scores = new Map();
  const res = items.filter((it) => {
    if ((it.cerrado ? "closed" : "open") !== state) return false;
    for (const r of f.repos) if ((it.repo ?? "").toLowerCase().includes(r.v) === r.no) return false;
    for (const l of f.labels) if ((it.etiquetas ?? []).some((e) => e === l.v || labelName(e) === l.v) === l.no) return false;
    if (f.text) {
      const s = fuzzyScore(f.text, [it.titulo, it.repo, it.rama, it.ticket, ...(it.etiquetas ?? []), ...(it.etiquetas ?? []).map(labelName)].filter(Boolean).join(" "));
      if (s < 0) return false;
      scores.set(it.id, s);
    }
    return true;
  });
  const t = (it) => (state === "closed" ? it.cerrado : it.creado) ?? 0;
  return res.sort((a, b) => (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0) || (f.sorted === "oldest" ? t(a) - t(b) : t(b) - t(a)));
}

// Labels of a checkout from git output. All raw text, nothing is executed.
//   porcelain: `git status --porcelain`; unpushed: output of `git log @{u}..` (or the unpublished ones);
//   lastCommit: ms of the last commit; rama: branch name.
export function gitLabels({ porcelain, unpushed, lastCommit, rama: branch, now = Date.now() }) {
  const et = [];
  if ((porcelain ?? "").trim()) et.push("sin-commit");
  if ((unpushed ?? "").trim()) et.push("sin-push");
  if (branch && !BASE_BRANCHES.includes(branch) && branch !== "(detached)" && lastCommit && now - lastCommit > DAYS3) et.push("olvidado");
  return et;
}

// Critical + high from a /audit ultima.json (raw text). 0 if missing, corrupt or without summary.
export function severeVulnerabilities(text) {
  try {
    const r = JSON.parse(text)?.resumen;
    const n = (x) => (Number.isFinite(Number(x)) && Number(x) > 0 ? Math.floor(Number(x)) : 0);
    return n(r?.critica) + n(r?.alta);
  } catch {
    return 0;
  }
}

export const vulnerabilitiesTitle = (n) => `${n} critical/high ${n === 1 ? "vulnerability" : "vulnerabilities"}`;

const BAD_CI = new Set(["FAILURE", "TIMED_OUT", "ERROR", "STARTUP_FAILURE", "ACTION_REQUIRED"]);

// `gh pr list --json number,title,headRefName,reviewDecision,statusCheckRollup,comments,author,createdAt,url`
export function evaluatePrs(json) {
  let list;
  try { list = typeof json === "string" ? JSON.parse(json || "[]") : json; } catch { return []; }
  if (!Array.isArray(list)) return [];
  return list.flatMap((pr) => {
    const et = [];
    const mine = pr.author?.login;
    const others = (pr.comments ?? []).filter((c) => c.author?.login && c.author.login !== mine && !/\[bot\]$|^app\//.test(c.author.login));
    if (pr.reviewDecision === "CHANGES_REQUESTED" || others.length) et.push("pr-comentarios");
    if ((pr.statusCheckRollup ?? []).some((c) => BAD_CI.has(c.conclusion) || BAD_CI.has(c.state))) et.push("ci-rojo");
    if (!et.length) return [];
    return [{ numero: pr.number, titulo: pr.title, rama: pr.headRefName, url: pr.url, creado: Date.parse(pr.createdAt) || null, etiquetas: et }];
  });
}

// Detected now (not closed) against what is saved. An automatic one no longer detected closes itself;
// a closed one that shows up again reopens. Manual ones are left alone. Old closed ones are pruned.
export function reconcile(stored, detected, now = Date.now()) {
  const seen = new Set(detected.map((d) => d.id));
  const previous = new Map(stored.map((g) => [g.id, g]));
  const out = [];
  for (const g of stored) {
    if (g.tipo !== "auto" || seen.has(g.id)) out.push(g);
    else if (!seen.has(g.id)) {
      if (!g.cerrado) out.push({ ...g, cerrado: now });
      else if (now - g.cerrado < 30 * 86400000) out.push(g);
    }
  }
  for (const d of detected) {
    const g = previous.get(d.id);
    if (!g) out.push({ ...d, tipo: "auto", creado: d.creado ?? now, cerrado: null });
    else {
      const i = out.findIndex((x) => x.id === d.id);
      const reopens = Boolean(g.cerrado);
      out[i] = { ...g, ...d, tipo: "auto", creado: reopens ? (d.creado ?? now) : (g.creado ?? d.creado ?? now), cerrado: null };
    }
  }
  return out;
}

export function newManual({ titulo: title, repo, etiquetas: labels }, now = Date.now()) {
  const et = [...new Set(["manual", ...(labels ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean)])];
  return { id: `manual:${now}:${Math.random().toString(36).slice(2, 6)}`, tipo: "manual", titulo: title.trim(), repo: (repo ?? "").trim(), rama: null, ticket: null, etiquetas: et, creado: now, cerrado: null };
}

export function close(items, id, now = Date.now()) {
  return items.map((it) => (it.id === id && !it.cerrado ? { ...it, cerrado: now } : it));
}

export function parseStore(text) {
  try {
    const d = JSON.parse(text);
    return Array.isArray(d?.items) ? d.items : [];
  } catch {
    return [];
  }
}
export const serialize = (items) => JSON.stringify({ version: 1, items }, null, 1);
