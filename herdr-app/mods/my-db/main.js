// Viewer of the last SQL query Claude ran (hooks/db-visor.sh saves it in data/db-ultima.json).
//  - `db-panel` layout block, below the terminal: 0 px until a new query arrives; then it opens
//    (layout.resize) with the query on top and the result as a table, only in that query's tab. ✕ collapses it.

import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, theme, run, spaces, panes, checking } from "herdr";

const FILE = "$HOME/.config/herdr-app/data/db-ultima.json";
const MAX_ROWS = 200;
const HEIGHT = 300;
const read = async () => {
  try {
    const r = await exec("sh", ["-c", `cat ${FILE} 2>/dev/null`]);
    return r.stdout ? JSON.parse(r.stdout) : null;
  } catch { return null; }
};

// Gets {col: value} rows from whatever the tool returns; if there is no table, returns the text.
const toRows = (x) => {
  if (typeof x === "string") { try { return toRows(JSON.parse(x)); } catch { return { text: x }; } }
  if (Array.isArray(x)) {
    if (x.length && x.every((r) => r && typeof r === "object" && !Array.isArray(r))) {
      if (x.every((r) => r.type === "text" && "text" in r)) return toRows(x.map((r) => r.text).join("\n"));
      return { rows: x };
    }
    if (x.length && x.every((r) => Array.isArray(r))) return { rows: x.map((r) => Object.fromEntries(r.map((v, i) => [`#${i + 1}`, v]))) };
    return { text: JSON.stringify(x, null, 1) };
  }
  if (x && typeof x === "object") {
    for (const k of ["rows", "results", "data", "result"]) if (x[k] != null && k !== "result") { const r = toRows(x[k]); if (r.rows) return r; }
    if (x.result != null) return toRows(x.result);
    if (x.content != null) return toRows(x.content);
    return { text: JSON.stringify(x, null, 1) };
  }
  return { text: String(x ?? "") };
};
const cell = (v) => (v == null ? "NULL" : typeof v === "object" ? JSON.stringify(v) : String(v));
const time = (ts) => new Date(ts * 1000).toTimeString().slice(0, 8);

export default class Db extends View {
  init(_props, cx) {
    this.d = null;
    this.lastSeen = 0;
    this.px = null;
    if (checking()) return;
    const height = (px) => { if (px !== this.px) { this.px = px; run("layout.resize", { id: "db-panel", px }); } };
    this.height = height;
    // Only unfolds in the tab (of an active space) running the terminal that made the query.
    const inItsTab = (d) => { const p = panes().find((x) => x.terminal === d.terminal); return !!p && spaces().some((sp) => sp.active && (sp.tabs ?? []).some((tb) => tb.active && tb.id === p.tab)); };
    const tick = (cx2) => cx2.spawn(async (cx3) => {
      const d = await read();
      if (d && d.ts !== this.lastSeen) { const first = !this.lastSeen; this.lastSeen = d.ts; this.d = d; this.cerrado = first; }   // whatever predates startup opens nothing
      height(this.d && !this.cerrado && inItsTab(this.d) ? HEIGHT : 0);
      cx3.notify();
    });
    tick(cx);
    cx.timer.every(1500, tick);
  }

  render(cx) {
    const t = theme();
    const root = v_flex().id("db").size_full().min_h(0).p(10).gap(8).bg("#1b1d2b").rounded(10).border_1().border_color("#d9a6ff").text_size(12.5);
    const d = this.d;
    if (!d) return root.child(div().text_color(t.dim).child("No queries yet. They will appear when Claude uses a database."));
    const r = toRows(d.response);
    root.child(h_flex().flex_none().gap(8).text_size(11).text_color(t.dim)
      .child(div().child(time(d.ts))).child(div().flex_1().truncate().child(String(d.tool).replace(/^mcp__/, ""))).child(div().id("db-x").px(6).cursor_pointer().hover((s2) => s2.text_color(t.foreground)).on_click((_e, c) => { this.cerrado = true; this.height(0); c.notify(); }).child("✕")));
    root.child(div().flex_none().max_h(110).overflow_hidden().px(10).py(8).rounded(6).bg("#252842").text_color(t.foreground).child(String(d.query)));
    if (!r.rows) {
      return root.child(div().flex_1().min_h(0).overflow_y_scrollbar().id("db-text").px(10).py(8).rounded(6).bg("#252842").text_color(t.foreground).child(r.text || "(no result)"));
    }
    const rows = r.rows.slice(0, MAX_ROWS);
    const cols = [...new Set(rows.slice(0, 50).flatMap((f) => Object.keys(f)))];
    const width = (c) => Math.min(280, Math.max(60, 14 + 7.4 * Math.max(c.length, ...rows.slice(0, 50).map((f) => cell(f[c]).length))));
    const row = (f, i, isHeader) => h_flex().flex_none().h(26).items_center().px(8).gap(12).bg(isHeader ? "#252842" : i % 2 ? "#20233a" : "#1b1d2b")
      .children(cols.map((c) => div().flex_none().w(width(c)).truncate().text_color(isHeader ? t.muted : cell(f[c]) === "NULL" ? t.dim : t.foreground).child(isHeader ? c : cell(f[c]))));
    root.child(v_flex().id("db-table").flex_1().min_h(0).overflow_y_scrollbar().rounded(6).border_1().border_color(t.border)
      .child(row(null, 0, true)).children(rows.map((f, i) => row(f, i, false))));
    return root.child(div().flex_none().text_size(11).text_color(t.dim).child(`${r.rows.length} rows${r.rows.length > MAX_ROWS ? ` (showing ${MAX_ROWS})` : ""}`));
  }
}
