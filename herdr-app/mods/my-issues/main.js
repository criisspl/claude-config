// GitHub Issues-style to-dos + command palette.
//  - With props { bar: true } (the layout's «pendientes» block) it is the engine and the counter: every ~60 s it looks at
//    git and gh of the open spaces without blocking the UI, derives the automatic labels and saves them.
//  - Without props (ctrl-shift-j or clicking the counter) it is the palette: Open/Closed tabs, typed
//    filters («is:open repo:web label:ci-failing -label:manual sort:oldest»), jump to space/agent/branch,
//    open PR, «New to-do» and «Close to-do». Keyboard only: arrows, Tab, Enter, Esc.
// To-dos are saved in ~/.config/herdr-app/pendientes.json (not in localStorage).
// What is shared with other mods goes through shared(): "pendientes.items" and "pendientes.ramas".

import { View, div } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { spaces, panes, agents, run, exec, theme, shared, setShared, openOverlay, closeOverlay, props, checking } from "herdr";
import {
  isPersonal, ticketOf, repoName, age, fuzzyScore, parseFilter, hasFilters, applyFilter,
  gitLabels, evaluatePrs, severeVulnerabilities, vulnerabilitiesTitle, reconcile, newManual, close, parseStore, serialize, labelName, BASE_BRANCHES,
} from "./logic.js";

const TODOS_FILE = "$HOME/.config/herdr-app/pendientes.json";
const REFRESH = 60000;
const CONCURRENCY = 3;
const PERSONAL = "#f0a0c8"; // personal account accent (the same in my-tabs and my-agents)
const COLOR = { "agente-esperando": "#e5c23a", "ci-rojo": "#ef5350", "pr-comentarios": "#e08a4f", "sin-commit": "#5b8def", "sin-push": "#8b7cf6", olvidado: "#8a8fa3", vulnerabilidad: "#ef5350", manual: "#3fae6a" };
const GH = "gh pr list --author @me --limit 30 --json number,title,headRefName,reviewDecision,statusCheckRollup,comments,author,createdAt,url";

const withoutMe = (n) => (n ?? "").replace(/^me\s*·\s*/i, "");
const place = (s, ps) => {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
};
const ghEnv = (personal) => (personal ? 'GH_CONFIG_DIR="$HOME/.config/gh-personal" ' : "");

async function read() {
  const r = await exec("sh", ["-c", `cat "${TODOS_FILE}" 2>/dev/null`]);
  return parseStore(r.stdout);
}
async function save(items) {
  // The content goes as an argument ($1): no stdin needed.
  await exec("sh", ["-c", `f="${TODOS_FILE}"; mkdir -p "$(dirname "$f")" && printf %s "$1" > "$f.tmp" && mv "$f.tmp" "$f"`, "sh", serialize(items)]);
}
const publish = (items) => setShared("pendientes.items", items);
const openItems = () => (shared("pendientes.items") ?? []).filter((i) => !i.cerrado);

// Jumps to the space (and its agent, if any) of a to-do or a space.
function skip({ spaceId, dir, repo }) {
  const ps = panes();
  const sp = spaces().find((s) => s.id === spaceId) ?? spaces().find((s) => dir && place(s, ps) === dir) ?? (repo ? spaces().find((s) => (shared("pendientes.ramas") ?? {})[place(s, ps)]?.repo === repo) : null);
  if (!sp) return false;
  const ag = agents().find((a) => a.space === sp.id && a.status === "blocked") ?? agents().find((a) => a.space === sp.id);
  if (ag) run("pane.focus", { pane: ag.pane });
  else run("space.select", { id: sp.id });
  return true;
}

export default class Todos extends View {
  init(_props, cx) {
    this.gitInfo = new Map();
    this.prs = [];
    this.busy = false;
    this.scroll = ScrollHandle.new();
    this.q = "";
    this.tab = "open";
    this.at = 0;
    this.mode = "buscar"; // buscar | cerrar | nuevo
    this.step = 0;
    this.form = {};
    this.handle = cx.focus_handle();
    if (!props()?.bar) {
      this.handle.focus();
      return;
    }
    if (checking()) return;
    cx.spawn(async (cx) => {
      try { publish(await read()); } catch { publish([]); }
      this.refreshAll(cx);
      cx.notify();
    });
    cx.timer.every(REFRESH, (cx) => this.refreshAll(cx));
    // Agent state changes often: just recompute, without launching anything.
    cx.timer.every(5000, (cx) => { this.merge().then(() => cx.notify()).catch(() => {}); });
  }

  // ---------- engine ----------
  refreshAll(cx) {
    if (this.busy) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      try { await this.cycle(); } catch { /* no data this time: the previous one is kept */ }
      this.busy = false;
      cx.notify();
    });
  }

  async cycle() {
    const ps = panes();
    const places = new Map();
    for (const s of spaces()) {
      if (s.machine) continue; // local machine only
      const dir = place(s, ps);
      if (dir && !places.has(dir)) places.set(dir, { dir, personal: isPersonal(s.name), nombre: s.name, spaceId: s.id });
    }
    const dirs = [...places.values()];
    const added = new Map();
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, dirs.length) }, async () => {
      while (next < dirs.length) {
        const l = dirs[next++];
        try {
          const info = await this.checkGit(l);
          if (info) added.set(l.dir, info);
        } catch {
          const before = this.gitInfo.get(l.dir);
          if (before) added.set(l.dir, before); // couldn't ask: keep it
        }
      }
    }));
    this.gitInfo = added;
    // Once per repo: your own PRs.
    const repos = new Map();
    for (const i of added.values()) if (!repos.has(i.common)) repos.set(i.common, i);
    const list = [...repos.values()];
    const prs = [];
    next = 0;
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, list.length) }, async () => {
      while (next < list.length) {
        const i = list[next++];
        try {
          const r = await exec("sh", ["-c", `${ghEnv(i.personal)}${GH}`], { cwd: i.dir, timeout: 30000 });
          if (r.code !== 0) throw new Error("gh");
          for (const pr of evaluatePrs(r.stdout)) {
            const same = [...added.values()].find((g) => g.common === i.common && g.rama === pr.rama) ?? i;
            prs.push({ id: `pr:${i.repo}#${pr.numero}`, titulo: `#${pr.numero} ${pr.titulo}`, repo: i.repo, rama: pr.rama, ticket: ticketOf(pr.rama), etiquetas: pr.etiquetas, creado: pr.creado, dir: same.dir, spaceId: same.spaceId, personal: i.personal, pr: pr.numero });
          }
        } catch {
          // gh without network or session: that repo's open PRs stay as they were
          for (const p of openItems()) if (p.id.startsWith(`pr:${i.repo}#`)) prs.push(p);
        }
      }
    }));
    this.prs = prs;
    const branches = Object.fromEntries([...added.values()].map((i) => [i.dir, { rama: i.rama, ticket: i.ticket, repo: i.repo, personal: i.personal }]));
    if (JSON.stringify(branches) !== JSON.stringify(shared("pendientes.ramas"))) setShared("pendientes.ramas", branches);
    await this.merge();
  }

  async checkGit(l) {
    const g = (args) => exec("git", args, { cwd: l.dir, timeout: 20000 });
    const [top, st, br, ct, root] = await Promise.all([
      g(["rev-parse", "--path-format=absolute", "--git-common-dir"]),
      g(["--no-optional-locks", "status", "--porcelain"]),
      g(["symbolic-ref", "-q", "--short", "HEAD"]),
      g(["log", "-1", "--format=%ct"]),
      g(["rev-parse", "--show-toplevel"]),
    ]);
    if (top.code !== 0) return null; // not a repo
    const branch = br.code === 0 ? br.stdout.trim() : "(detached)";
    let push = await g(["log", "--oneline", "@{u}.."]);
    // No upstream: what no remote has (except on the main branch)
    if (push.code !== 0) push = BASE_BRANCHES.includes(branch) ? { stdout: "" } : await g(["log", "--oneline", "-20", "HEAD", "--not", "--remotes"]);
    const labels = gitLabels({ porcelain: st.stdout, unpushed: push.stdout, lastCommit: (parseInt(ct.stdout, 10) || 0) * 1000, rama: branch });
    const common = top.stdout.trim();
    // /audit audit: critical + high from <root>/.claude/auditoria/ultima.json (0 if none)
    let vulns = 0;
    if (root.code === 0 && root.stdout.trim()) {
      const u = await exec("sh", ["-c", 'cat "$1/.claude/auditoria/ultima.json" 2>/dev/null', "sh", root.stdout.trim()]);
      vulns = severeVulnerabilities(u.stdout);
    }
    return { vulns, dir: l.dir, spaceId: l.spaceId, nombre: l.nombre, personal: l.personal, common, repo: repoName(common), rama: branch, ticket: ticketOf(branch), etiquetas: labels };
  }

  async merge() {
    const base = shared("pendientes.items");
    if (!base) return; // file not loaded yet
    const alive = agents();
    const det = [];
    for (const i of this.gitInfo.values()) {
      const et = [...i.etiquetas];
      if (alive.some((a) => a.space === i.spaceId && a.status === "blocked")) et.unshift("agente-esperando");
      if (et.length) det.push({ id: `git:${i.dir}`, titulo: withoutMe(i.nombre), repo: i.repo, rama: i.rama, ticket: i.ticket, etiquetas: et, dir: i.dir, spaceId: i.spaceId, personal: i.personal });
    }
    det.push(...this.prs);
    const fresh = reconcile(base, det, Date.now());
    if (JSON.stringify(fresh) === JSON.stringify(base)) return;
    publish(fresh);
    await save(fresh);
  }

  // ---------- palette ----------
    const items = shared("pendientes.items") ?? [];
    if (this.mode === "cerrar") {
      const f = parseFilter(this.q);
      return applyFilter(items.filter((i) => i.tipo === "manual"), f, "open").map((it) => ({ tipo: "pend", it, closes: true }));
    }
    const f = parseFilter(this.q);
    const rows = applyFilter(items, f, this.tab).map((it) => ({ tipo: "pend", it }));
    const text = f.text;
    const branches = shared("pendientes.ramas") ?? {};
    const ps = panes();
    if (text) {
      const jumps = spaces().map((s) => {
        const r = branches[place(s, ps)] ?? {};
        const ags = agents().filter((a) => a.space === s.id);
        const state = ags.some((a) => a.status === "blocked") ? "waiting" : ags.some((a) => a.status === "working") ? "working" : ags.length ? "ready" : "";
        const has = [s.name, r.repo, r.rama, r.ticket, state, { waiting: "esperando", working: "trabajando", ready: "listo" }[state]].filter(Boolean).join(" ");
        return { tipo: "salto", s, r, state, scores: fuzzyScore(text, has), dir: place(s, ps) };
      }).filter((x) => x.scores >= 0).sort((a, b) => b.scores - a.scores);
      rows.push(...jumps);
    }
    const actions = [
      { id: "nuevo", label: "New to-do" },
      { id: "cerrar", label: "Close to-do" },
    ].filter((a) => !text || fuzzyScore(text, a.label) >= 0);
    rows.push(...actions.map((a) => ({ tipo: "accion", a })));
    return rows;
  }

  // In the side panel (props.panel) there is no overlay to close.
  close() { if (!props()?.panel) closeOverlay(props()?.overlay); }

  choose(row, cx) {
    if (!row) return;
    if (row.tipo === "accion") {
      if (row.a.id === "nuevo") {
        const act = spaces().find((s) => s.active);
        const r = act ? (shared("pendientes.ramas") ?? {})[place(act, panes())] : null;
        Object.assign(this, { mode: "nuevo", step: 0, form: { defaultRepo: r?.repo ?? "" }, q: "", at: 0 });
      } else if (row.a.id === "cerrar") Object.assign(this, { mode: "cerrar", q: "", at: 0 });
      this.handle.focus();
      cx.notify();
      return;
    }
    if (row.tipo === "salto") {
      skip({ spaceId: row.s.id });
      this.close();
      return;
    }
    const it = row.it;
    if (row.closes) {
      const fresh = close(shared("pendientes.items") ?? [], it.id);
      publish(fresh);
      save(fresh).catch(() => {});
      this.at = 0;
      cx.notify();
      return;
    }
    if (it.cerrado) return;
    if ((it.etiquetas ?? []).includes("vulnerabilidad")) {
      openOverlay({ mod: "my-audit", kind: "dialog", width: 820, height: 600, props: { spaceId: it.spaceId } });
      this.close();
      return;
    }
    if (it.pr) exec("sh", ["-c", `${ghEnv(it.personal)}gh pr view ${Number(it.pr)} --web`], { cwd: it.dir }).catch(() => {});
    else if (!skip(it)) return;
    this.close();
  }

  formView(cx) {
    const v = this.q.trim();
    if (this.step === 0) {
      if (!v) return;
      this.form.titulo = v;
      this.q = this.form.defaultRepo;
    } else if (this.step === 1) {
      this.form.repo = v;
      this.q = "";
    } else {
      const it = newManual({ titulo: this.form.titulo, repo: this.form.repo, etiquetas: v.split(",") }, Date.now());
      const fresh = [it, ...(shared("pendientes.items") ?? [])];
      publish(fresh);
      save(fresh).catch(() => {});
      Object.assign(this, { mode: "buscar", tab: "open", q: "", at: 0, step: 0 });
      cx.notify();
      return;
    }
    this.step++;
    cx.notify();
  }

  handleKey(e, cx) {
    const k = e.key;
    const rows = this.mode === "nuevo" ? [] : this.rows();
    const n = rows.length;
    if (k === "escape") {
      if (this.mode !== "buscar") Object.assign(this, { mode: "buscar", q: "", at: 0, step: 0 });
      else return this.close();
    } else if (k === "down" && n) this.at = (this.at + 1) % n;
    else if (k === "up" && n) this.at = (this.at + n - 1) % n;
    else if ((k === "tab" || k === "left" || k === "right") && this.mode === "buscar") Object.assign(this, { tab: this.tab === "open" ? "closed" : "open", at: 0 });
    else if (k === "enter") {
      if (this.mode === "nuevo") return this.formView(cx);
      return this.choose(rows[Math.min(this.at, n - 1)], cx);
    } else if (k === "backspace") { this.q = this.q.slice(0, -1); this.at = 0; }
    else if (k === "space") { this.q += " "; this.at = 0; }
    else {
      const ch = e.key_char ?? (k.length === 1 ? k : null);
      if (!ch) return;
      this.q += ch;
      this.at = 0;
    }
    if (this.mode !== "nuevo" && n) this.scroll.scroll_to_item(Math.min(this.at, n - 1));
    cx.notify();
  }

  pill(t, text, color) {
    return div().flex_none().px(6).h(16).rounded(5).bg(color + "26").text_size(10.5).text_color(color).flex().items_center().child(text);
  }

  row(t, f, i, now) {
    const sel = i === this.at;
    const base = h_flex().id(`pf-${i}`).h(44).px(10).gap(9).rounded(7).flex_none().items_center()
      .when(sel, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => this.choose(f, cx));
    if (f.tipo === "accion") return base.h(32).child(div().text_color(t.accent).child("›")).child(div().flex_1().text_color(t.foreground).child(f.a.label));
    if (f.tipo === "salto") {
      const per = isPersonal(f.s.name);
      return base
        .child(div().text_color(t.dim).child("→"))
        .child(v_flex().flex_1().min_w(0)
          .child(div().truncate().text_color(per ? PERSONAL : t.foreground).child(withoutMe(f.s.name)))
          .child(div().truncate().text_size(11).text_color(t.dim).child([f.r.repo, f.r.rama, f.state].filter(Boolean).join(" · "))));
    }
    const it = f.it;
    const when = it.cerrado ? `closed ${age(it.cerrado, now)} ago` : `${age(it.creado, now)} ago`;
    return base
      .child(div().size(8).flex_none().rounded(4).bg(it.cerrado ? t.dim : (it.personal ? PERSONAL : t.done)))
      .child(v_flex().flex_1().min_w(0)
        .child(h_flex().gap(6).items_center()
          .child(div().min_w(0).truncate().text_color(it.cerrado ? t.muted : t.foreground).child(it.titulo))
          .children((it.etiquetas ?? []).map((e) => this.pill(t, labelName(e), COLOR[e] ?? t.dim)))
          .when(Boolean(it.personal), (el) => el.child(this.pill(t, "personal", PERSONAL))))
        .child(div().truncate().text_size(11).text_color(t.dim).child([it.repo, it.ticket && it.rama ? `${it.ticket} · ${it.rama}` : it.rama, when].filter(Boolean).join(" · "))));
  }

  render(cx) {
    const t = theme();
    if (props()?.bar) return this.bar(t);
    const now = Date.now();
    const all = shared("pendientes.items") ?? [];
    const nAb = all.filter((i) => !i.cerrado).length, nCe = all.length - nAb;
    const fresh = this.mode === "nuevo";
    const rows = fresh ? [] : this.rows();
    const STEPS = ["To-do title", "Repo (optional, e.g. web)", "Comma-separated labels (optional)"];
    const tabBtn = (id, txt, n) => div().id(`tab-${id}`).px(10).h(26).rounded(6).flex().items_center().text_size(12)
      .bg(this.tab === id && this.mode === "buscar" ? t.selected : t.popover)
      .text_color(this.tab === id && this.mode === "buscar" ? t.foreground : t.muted)
      .hover((s) => s.bg(t.hover)).on_click((_e, cx) => { this.tab = id; this.mode = "buscar"; this.at = 0; cx.notify(); })
      .child(`${txt} ${n}`);
    return v_flex().id("todos").track_focus(this.handle).on_mouse_down("left", () => this.handle.focus()).size_full().min_h(0).p(8).gap(6).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => this.handleKey(e, cx))
      .child(h_flex().gap(6).items_center().px(4)
        .child(tabBtn("open", "Open", nAb)).child(tabBtn("closed", "Closed", nCe))
        .child(div().flex_1())
        .child(div().text_size(11).text_color(t.dim).child(this.mode === "cerrar" ? "Enter closes the to-do · Esc goes back" : fresh ? "Enter next · Esc cancels" : "Tab: Open/Closed")))
      .child(h_flex().h(34).px(10).gap(8).items_center().rounded(7).bg(t.raised).border(1).border_color(t.border)
        .child(div().text_color(t.accent).child(fresh ? `${this.step + 1}/3` : "›"))
        .child(div().flex_1().truncate().text_color(this.q ? t.foreground : t.dim).child(this.q ? `${this.q}▏` : (fresh ? STEPS[this.step] : "is:open repo:web label:ci-failing -label:manual sort:oldest · or search a ticket, branch or space")))
        )
      .when(!fresh, (el) => el.child(v_flex().id("pf-list").flex_1().min_h(0).overflow_y_scrollbar().mode("always").track_scroll(this.scroll)
        .children(rows.length ? rows.map((f, i) => this.row(t, f, i, now)) : [div().px(10).py(12).text_color(t.dim).child("Nothing to show with that filter.")])));
  }

  bar(t) {
    const all = shared("pendientes.items");
    const n = (all ?? []).filter((i) => !i.cerrado).length;
    const urgent = (all ?? []).filter((i) => !i.cerrado && (i.etiquetas ?? []).some((e) => e === "agente-esperando" || e === "ci-rojo" || e === "pr-comentarios")).length;
    return h_flex().id("todos-bar").size_full().px(10).gap(6).items_center().justify_end().bg(t.chrome).border_t(1).border_color(t.border)
      .text_size(11.8).text_color(n ? t.foreground : t.dim).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click(() => { run("layout.select", { stack: "panel-body", child: "p-issues" }); run("layout.show", { id: "panel" }); })
      .child(div().text_color(t.muted).child("Issues"))
      .child(div().font_semibold().text_color(urgent ? "#e5c23a" : t.foreground).child(all ? String(n) : "–"));
  }
}
