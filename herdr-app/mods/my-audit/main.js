// Security audit panel for the active space's project (written by the /audit skill).
//  - Opened from the my-todos palette («Security audit») or from a `vulnerability` to-do
//    (in that case with props { spaceId }). No key of its own.
//  - Reads <repo root>/.claude/auditoria/ultima.json and historial.jsonl with exec (cat).
//  - Arrows navigate, Enter sends `/audit fix <id>` to the space's agent (or `/audit` on «Run audit again»),
//    Esc closes. Sending uses the `herdr pane send-text` CLI, like the cw script.

import { View, div } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { spaces, panes, agents, exec, theme, closeOverlay, props, checking } from "herdr";
import {
  SEVERITIES, SEV_COLOR, SEV_NAMES, TYPES, TYPE_NAMES, AUDIT_COMMAND, parseLatest, parseHistory,
  sortFindings, barWidth, stackedSegments, lastRuns, trend, toolsByStatus,
  findingPlace, findingNote, fixCommand, shortDate,
} from "./logic.js";

const OK = "#3fae6a";
const BAR_WIDTH = 120;
const COLUMN_HEIGHT = 44;

const place = (s, ps) => {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
};
const cat = async (filePath) => (await exec("sh", ["-c", 'cat "$1" 2>/dev/null', "sh", filePath])).stdout;

export default class Audit extends View {
  init(_props, cx) {
    this.u = null;
    this.hist = [];
    this.loaded = false;
    this.at = 0;
    this.warning = "";
    this.spaceId = null;
    this.scroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    this.handle.focus();
    if (checking()) return;
    cx.spawn(async (cx) => {
      try { await this.load(); } catch { /* no data: shows «No audit» */ }
      this.loaded = true;
      this.at = this.u?.hallazgos.length ? 1 : 0; // the first row is «Run audit again»
      cx.notify();
    });
  }

  async load() {
    const ps = panes();
    const sp = spaces().find((s) => s.id === props()?.spaceId) ?? spaces().find((s) => s.active);
    if (!sp) return;
    this.spaceId = sp.id;
    const dir = place(sp, ps);
    const r = await exec("git", ["rev-parse", "--show-toplevel"], { cwd: dir, timeout: 20000 });
    if (r.code !== 0 || !r.stdout.trim()) return;
    const base = `${r.stdout.trim()}/.claude/auditoria`;
    this.u = parseLatest(await cat(`${base}/ultima.json`));
    this.hist = parseHistory(await cat(`${base}/historial.jsonl`));
  }

  rows() {
    return [{ action: true }, ...sortFindings(this.u?.hallazgos ?? []).map((h) => ({ h }))];
  }

  // Sends text to the space's agent (the waiting one, if several) with the herdr CLI, as cw does.
  async send(text, cx) {
    const ag = agents().find((a) => a.space === this.spaceId && a.status === "blocked") ?? agents().find((a) => a.space === this.spaceId);
    if (!ag) { this.warning = "There is no agent in this space."; cx.notify(); return; }
    try {
      const r = await exec("herdr", ["pane", "send-text", ag.pane, `${text}\n`], { timeout: 15000 });
      if (r.code !== 0) throw new Error("send-text");
      closeOverlay(props()?.overlay);
    } catch {
      this.warning = `Could not send to the agent. Type it yourself: ${text}`;
      cx.notify();
    }
  }

  choose(f, cx) {
    if (!f) return;
    if (f.action) return this.send(AUDIT_COMMAND, cx);
    const c = fixCommand(f.h.id);
    if (!c) { this.warning = "This finding has no valid id."; cx.notify(); return; }
    return this.send(c, cx);
  }

  handleKey(e, cx) {
    const k = e.key;
    const rows = this.rows();
    const n = rows.length;
    if (k === "escape") return closeOverlay(props()?.overlay);
    if (k === "down") this.at = (this.at + 1) % n;
    else if (k === "up") this.at = (this.at + n - 1) % n;
    else if (k === "enter") return this.choose(rows[Math.min(this.at, n - 1)], cx);
    else return;
    this.warning = "";
    this.scroll.scroll_to_item(Math.min(this.at, n - 1));
    cx.notify();
  }

  pill(text, color) {
    return div().flex_none().px(6).h(16).rounded(5).bg(color + "26").text_size(10.5).text_color(color).flex().items_center().child(text);
  }

  // Horizontal bars: label, bar proportional to the maximum and number.
  chart(t, title, data) {
    const max = Math.max(0, ...data.map((d) => d.value));
    return v_flex().flex_1().min_w(0).gap(3)
      .child(div().text_size(11).text_color(t.muted).child(title))
      .children(data.map((d) => h_flex().gap(6).items_center()
        .child(div().w(70).text_size(11).text_color(t.dim).child(d.nombre))
        .child(div().h(9).w(barWidth(d.value, max, BAR_WIDTH)).rounded(2).bg(d.color))
        .child(div().text_size(11).font_semibold().text_color(d.value ? t.foreground : t.dim).child(String(d.value)))));
  }

  evolution(t) {
    const hs = lastRuns(this.hist, 12);
    const tend = trend(hs);
    const max = Math.max(0, ...hs.map((h) => h.total));
    const arrowColor = !tend || tend.delta === 0 ? t.dim : tend.delta > 0 ? SEV_COLOR.critica : OK;
    return v_flex().flex_1().min_w(0).gap(3)
      .child(h_flex().gap(6).items_center()
        .child(div().text_size(11).text_color(t.muted).child("Trend"))
        .when(Boolean(tend), (el) => el.child(div().text_size(11).font_semibold().text_color(arrowColor).child(`${tend.arrow} ${tend.delta > 0 ? "+" : ""}${tend.delta}`))))
      .child(hs.length
        ? h_flex().gap(3).h(COLUMN_HEIGHT).children(hs.map((h) => v_flex().w(14).h(COLUMN_HEIGHT).justify_end()
          .children(stackedSegments(h.resumen, max, COLUMN_HEIGHT).map((s) => div().w(14).h(s.height).bg(SEV_COLOR[s.sev])))))
        : div().text_size(11).text_color(t.dim).child("No history"));
  }

  header(t) {
    const u = this.u;
    const hp = toolsByStatus(u.herramientas);
    return v_flex().gap(4).px(4)
      .child(h_flex().gap(8).items_center()
        .child(div().font_semibold().text_color(t.foreground).child(u.proyecto || "Project"))
        .child(div().text_color(t.muted).child(u.rama))
        .child(div().flex_1())
        .child(div().text_size(11).text_color(t.dim).child(u.ts ? `Audit of ${shortDate(u.ts)}` : "")))
      .child(h_flex().gap(5).items_center()
        .children(hp.ok.map((n) => this.pill(n, OK)))
        .children(hp.error.map((n) => this.pill(`${n}: error`, SEV_COLOR.critica)))
        .children(hp.unavailable.map((n) => this.pill(`${n}: not available`, t.dim))));
  }

  row(t, f, i) {
    const sel = i === this.at;
    const base = h_flex().id(`au-${i}`).px(10).gap(9).rounded(7).flex_none().items_center()
      .when(sel, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => this.choose(f, cx));
    if (f.action) return base.h(32).child(div().text_color(t.accent).child("›")).child(div().flex_1().text_color(t.foreground).child("Run audit again"));
    const h = f.h;
    const color = h.descartado ? t.dim : SEV_COLOR[h.severidad] ?? t.dim;
    return base.h(44)
      .child(this.pill(h.descartado ? "Discarded" : SEV_NAMES[h.severidad] ?? "?", color))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().text_color(t.foreground).child(String(h.titulo ?? h.id ?? "")))
        .child(div().truncate().text_size(11).text_color(t.dim).child([findingPlace(h), findingNote(h)].filter(Boolean).join(" · "))));
  }

  render(cx) {
    const t = theme();
    const root = v_flex().id("audit").track_focus(this.handle).size_full().min_h(0).p(8).gap(8).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => this.handleKey(e, cx));
    if (!this.loaded) return root.child(div().px(10).py(12).text_color(t.dim).child("Loading…"));
    const list = this.rows();
    const u = this.u;
    const footer = this.warning ? div().px(10).text_size(11).text_color(SEV_COLOR.critica).child(this.warning) : div().px(10).text_size(11).text_color(t.dim).child("↑↓ navigate · Enter sends to the agent · Esc closes");
    if (!u) {
      return root
        .child(div().px(10).py(12).text_color(t.dim).child("No audit: run /audit"))
        .child(this.row(t, list[0], 0))
        .child(footer);
    }
    return root
      .child(this.header(t))
      .child(h_flex().gap(14).px(4)
        .child(this.chart(t, "By severity", SEVERITIES.map((s) => ({ nombre: SEV_NAMES[s], value: u.resumen[s], color: SEV_COLOR[s] }))))
        .child(this.chart(t, "By type", TYPES.map((k) => ({ nombre: TYPE_NAMES[k], value: u.por_tipo[k], color: t.accent }))))
        .child(this.evolution(t)))
      .child(v_flex().id("au-list").flex_1().min_h(0).overflow_y_scrollbar().mode("always").track_scroll(this.scroll)
        .children(list.map((f, i) => this.row(t, f, i)))
        .when(list.length === 1, (el) => el.child(div().px(10).py(12).text_color(t.dim).child("No findings."))))
      .child(footer);
  }
}
