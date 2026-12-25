// DB explorer: pick a connection from ~/conexionesLocal (sections «##### NAME #####»), see its tables,
// write SQL and look at the result. Reads run without asking; any other statement asks for confirmation.
// The password is read only by the shell script in logic.js when executing (MYSQL_PWD): this file never sees it.

import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { exec, theme, checking, shared, setShared, openOverlay, closeOverlay, props } from "herdr";
import { connectionsArgv, mysqlArgv, saveArgv, deleteArgv, testArgv, detailArgv, parseDetail, validate, parseNames, parseTables, parseOutput, classify, filterTables, selectTableSql, MAX_ROWS } from "./logic.js";

const RED = "#ef5350";
const cell = (v) => (v == null ? "NULL" : String(v));

export default class DbExplorer extends View {
  init(_props, cx) {
    this.connections = [];
    this.modal = props()?.modal === "connections";
    if (this.modal) return this.initModal(cx);
    this.conn = null;
    this.tableList = [];
    this.q = "";
    this.res = null;      // { cols, rows, total } | { text, error }
    this.pend = null;     // { conn, sql, c }: statement waiting for confirmation
    this.running = false;
    this.filterInput = InputState.new({ placeholder: "Filter tables" });
    this.filterInput.on("change", (_e, cx2) => { this.q = this.filterInput.value(); cx2.notify(); });
    this.editor = TextareaState.new({ placeholder: "SQL (ctrl-enter runs)" });
    this.editor.set_auto_grow(3, 10);
    this.editor.on("submit", (_e, cx2) => this.execute(cx2));
    if (checking()) return;
    this.ver = shared("dbx.ver");
    this.reload(cx);
    // The modal (another view) notifies with shared("dbx.ver") on save/delete: the panel rereads the list.
    cx.timer.every(1000, (cx2) => { const v = shared("dbx.ver"); if (v !== this.ver) { this.ver = v; this.reload(cx2); } });
  }

  reload(cx) {
    cx.spawn(async (cx2) => {
      try { const [c, a] = connectionsArgv(); this.connections = parseNames((await exec(c, a)).stdout); }
      catch { this.res = { text: "Could not read ~/conexionesLocal", error: true }; }
      cx2.notify();
    });
  }

  // --- Connections modal (overlay) ---
  initModal(cx) {
    this.sel = null;          // name of the connection being edited, null = new
    this.msg = null;          // { text, error }
    this.confirm = false;
    this.busyForm = false;
    const field = (placeholder) => { const i = InputState.new({ placeholder }); i.on("change", (_e, cx2) => cx2.notify()); return i; };
    this.f = { name: field("Name"), host: field("Host"), user: field("User"), password: field("Password"), database: field("Database") };
    this.f.password.set_masked(true);
    if (checking()) return;
    this.reload(cx);
  }

  data() { const g = (k) => this.f[k].value(); return { name: g("name").trim(), host: g("host").trim(), user: g("user").trim(), password: g("password"), database: g("database").trim() }; }

  choose(name, cx) {
    this.sel = name; this.msg = null; this.confirm = false;
    for (const k of Object.keys(this.f)) this.f[k].set_value("");
    if (name) {
      this.f.name.set_value(name);
      cx.spawn(async (cx2) => {
        try {
          const [c, a] = detailArgv(name);
          const d = parseDetail((await exec(c, a)).stdout);
          if (this.sel === name) { this.f.host.set_value(d.host); this.f.user.set_value(d.user); this.f.database.set_value(d.database); }
        } catch { this.msg = { text: "Could not read the connection", error: true }; }
        cx2.notify();
      });
    }
    cx.notify();
  }

  // Runs an argv from logic.js; when it succeeds, notifies the panel and rereads the list.
  write(argv, ok, cx, nextSel) {
    this.busyForm = true; this.msg = null; cx.notify();
    cx.spawn(async (cx2) => {
      try {
        const r = await exec(argv[0], argv[1], { timeout: 20000 });
        if (r.code !== 0) this.msg = { text: "Could not write ~/conexionesLocal", error: true };
        else {
          this.msg = { text: ok };
          setShared("dbx.ver", Date.now());
          this.reload(cx2);
          if (nextSel !== undefined) this.sel = nextSel;
          if (nextSel === null) for (const k of Object.keys(this.f)) this.f[k].set_value("");
        }
      } catch { this.msg = { text: "Could not write ~/conexionesLocal", error: true }; }
      this.busyForm = false; cx2.notify();
    });
  }

  save(cx) {
    const d = this.data();
    const err = validate(d);
    if (err) { this.msg = { text: err, error: true }; cx.notify(); return; }
    this.write(saveArgv(d), `Saved «${d.name}»`, cx, d.name);
  }

  deleteConnection(cx) {
    const n = this.sel; this.confirm = false;
    if (n) this.write(deleteArgv(n), `Deleted «${n}»`, cx, null);
  }

  tryOut(cx) {
    const d = this.data();
    // Existing one with empty password: the saved one is tested (the password isn't read from JS).
    const usesSaved = !d.password && this.sel;
    if (!usesSaved) { const err = validate(d); if (err) { this.msg = { text: err, error: true }; cx.notify(); return; } }
    this.busyForm = true; this.msg = { text: "Testing…" }; cx.notify();
    cx.spawn(async (cx2) => {
      try {
        const [c, a] = usesSaved ? mysqlArgv(this.sel, "SELECT 1") : testArgv(d);
        const r = await exec(c, a, { timeout: 30000 });
        this.msg = r.code === 0 ? { text: usesSaved ? "Connection OK (with the saved data)" : "Connection OK" } : { text: (r.stderr || `mysql exited with code ${r.code}`).trim().slice(0, 300), error: true };
      } catch (e) { this.msg = { text: String(e?.message ?? e).slice(0, 200), error: true }; }
      this.busyForm = false; cx2.notify();
    });
  }

  renderModal() {
    const t = theme();
    const button = (id, txt, action, color) => div().id(id).flex_none().h(28).px(12).flex().items_center().rounded(6).cursor_pointer()
      .text_size(12).bg(color ?? t.raised).text_color(color ? "#fff" : t.foreground).hover((s) => s.opacity(0.85)).on_click((_e, cx) => { if (!this.busyForm) action(cx); }).child(txt);
    const item = (id, txt, on, action) => div().id(id).flex_none().h(26).px(8).flex().items_center().truncate().rounded(6).cursor_pointer().text_size(12)
      .bg(on ? t.selected : t.background).hover((s) => s.bg(t.hover)).on_click((_e, cx) => action(cx)).child(txt);
    const row = (et, k) => v_flex().flex_none().gap(2).child(div().text_size(11).text_color(t.muted).child(et))
      .child(Input.new(this.f[k]).h(28).px(8).rounded(6).border_1().border_color(t.input).bg(t.background).text_size(12));

    const list = v_flex().id("dbx-m-list").flex_none().w(190).h_full().gap(2).overflow_y_scrollbar().pr(8).border_r_1().border_color(t.border)
      .child(item("dbx-m-new", "+ New", this.sel === null, (cx) => this.choose(null, cx)))
      .children(this.connections.map((n) => item(`dbx-m-${n}`, n, n === this.sel, (cx) => this.choose(n, cx))));

    const form = v_flex().flex_1().min_w(0).gap(8).pl(12)
      .child(div().font_semibold().child(this.sel ? `Edit «${this.sel}»` : "New connection"))
      .child(row("Name", "name")).child(row("Host", "host")).child(row("User", "user"))
      .child(row(this.sel ? "Password (empty = keep the current one)" : "Password", "password")).child(row("Database", "database"))
      .when(this.msg, (el) => el.child(div().text_size(11.5).text_color(this.msg.error ? RED : t.muted).child(this.msg.text)))
      .child(this.confirm
        ? h_flex().gap(6).items_center().child(div().text_color(RED).child(`Delete «${this.sel}»?`))
          .child(button("dbx-m-yes", "Yes, delete", (cx) => this.deleteConnection(cx), RED)).child(button("dbx-m-no", "No", (cx) => { this.confirm = false; cx.notify(); }))
        : h_flex().gap(6).child(button("dbx-m-test", "Test", (cx) => this.tryOut(cx)))
          .child(button("dbx-m-save", "Save", (cx) => this.save(cx)))
          .child(button("dbx-m-delete", "Delete", (cx) => { if (this.sel) this.confirm = true; else this.msg = { text: "Pick a connection from the list first", error: true }; cx.notify(); }, RED))
          .child(button("dbx-m-close", "Close", () => closeOverlay(props()?.overlay))));

    return v_flex().id("dbx-modal").size_full().min_h(0).p(12).text_size(12.5).text_color(t.foreground).bg(t.background)
      .child(h_flex().flex_1().min_h(0).child(list).child(form));
  }

  connect(name, cx) {
    this.conn = name; this.tableList = []; this.res = null; this.pend = null;
    cx.spawn(async (cx2) => {
      const r = await this.sql(name, "SHOW TABLES");
      if (this.conn === name) { if (r.error) this.res = r; else this.tableList = parseTables(r.stdout); }
      cx2.notify();
    });
    cx.notify();
  }

  // Runs with mysql; returns {stdout} or {text, error}. Never includes the password (it doesn't go through here).
  async sql(conn, sql) {
    try {
      const [c, a] = mysqlArgv(conn, sql);
      const r = await exec(c, a, { timeout: 60000 });
      if (r.code !== 0) return { text: (r.stderr || `mysql exited with code ${r.code}`).trim().slice(0, 600), error: true };
      return { stdout: r.stdout };
    } catch (e) { return { text: String(e?.message ?? e).slice(0, 300), error: true }; }
  }

  execute(cx) {
    if (!this.conn || this.running || this.pend) return;
    const sql = this.editor.value();
    const c = classify(sql);
    if (!c.statements.length) return;
    if (!c.readOnly) { this.pend = { conn: this.conn, sql, c }; cx.notify(); return; }
    this.launch(this.conn, sql, cx);
  }

  launch(conn, sql, cx) {
    this.running = true; this.pend = null; cx.notify();
    cx.spawn(async (cx2) => {
      const r = await this.sql(conn, sql);
      this.res = r.error ? r : (r.stdout.trim() ? parseOutput(r.stdout) : { text: "OK (no rows)" });
      this.running = false;
      cx2.notify();
    });
  }

  render() {
    if (this.modal) return this.renderModal();
    const t = theme();
    const button = (id, txt, action, color) => div().id(id).flex_none().h(26).px(10).flex().items_center().rounded(6).cursor_pointer()
      .text_size(12).bg(color ?? t.raised).text_color(color ? "#fff" : t.foreground).hover((s) => s.opacity(0.85)).on_click((_e, cx) => action(cx)).child(txt);
    const root = v_flex().id("dbx").size_full().min_h(0).p(10).gap(8).text_size(12.5).text_color(t.foreground)
      .on_key_down((e, cx) => { if (e.key === "enter" && e.modifiers.control) { this.execute(cx); cx.stop_propagation(); } });

    // Connections
    root.child(h_flex().flex_none().items_start().gap(4)
      .child(div().id("dbx-cfg").flex_none().h(24).w(24).flex().items_center().justify_center().rounded(6).cursor_pointer().text_size(14).bg(t.raised).hover((s) => s.bg(t.hover))
        .on_click(() => openOverlay({ mod: "my-db-explorer", kind: "dialog", width: 760, height: 460, props: { modal: "connections" } })).child("⚙"))
      .child(h_flex().flex_1().min_w(0).flex_wrap().gap(4).children(this.connections.length ? this.connections.map((n) => {
      const on = n === this.conn;
      return div().id(`dbx-c-${n}`).flex_none().h(24).px(8).flex().items_center().rounded(6).cursor_pointer().text_size(12)
        .bg(on ? t.selected : t.raised).text_color(on ? t.foreground : t.muted).hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => this.connect(n, cx)).child(n);
    }) : [div().text_color(t.dim).child("No connections in ~/conexionesLocal")])));

    if (this.conn) {
      // Tables
      const ts = filterTables(this.tableList, this.q);
      root.child(Input.new(this.filterInput).flex_none().h(28).px(8).rounded(6).border_1().border_color(t.input).bg(t.background).text_size(12));
      root.child(v_flex().id("dbx-tables").flex_none().h(110).overflow_y_scrollbar().rounded(6).border_1().border_color(t.border)
        .children(ts.slice(0, 500).map((n) => div().id(`dbx-t-${n}`).flex_none().h(22).px(8).flex().items_center().truncate().cursor_pointer().text_size(12)
          .hover((s) => s.bg(t.hover)).on_click(() => this.editor.set_value(selectTableSql(n))).child(n))));
      // Editor
      root.child(Textarea.new(this.editor).flex_none().px(8).py(6).rounded(6).border_1().border_color(t.input).bg(t.background).text_size(12.5));
    }

    // Confirmation or button
    if (this.pend) {
      const p = this.pend;
      const noWhere = p.c.statements.some((s) => s.noWhere);
      root.child(v_flex().flex_none().gap(6).p(8).rounded(6).border_1().border_color(noWhere ? RED : t.border).bg(t.raised)
        .child(div().font_semibold().child(`This will write to ${p.conn}`))
        .when(noWhere, (el) => el.child(div().text_color(RED).font_semibold().child("UPDATE/DELETE without WHERE: affects every row.")))
        .child(div().max_h(110).overflow_hidden().text_size(11.5).text_color(t.muted).child(p.sql))
        .child(h_flex().gap(6)
          .child(button("dbx-ok", "Run", (cx) => this.launch(p.conn, p.sql, cx), RED))
          .child(button("dbx-no", "Cancel", (cx) => { this.pend = null; cx.notify(); }))));
    } else if (this.conn) {
      root.child(h_flex().flex_none().gap(8).items_center()
        .child(button("dbx-run", this.running ? "Running…" : "Run", (cx) => this.execute(cx)))
        .child(div().text_size(11).text_color(t.dim).child("ctrl-enter")));
    }

    // Result
    const r = this.res;
    if (r?.text != null) {
      root.child(div().id("dbx-text").flex_1().min_h(0).overflow_y_scrollbar().px(8).py(6).rounded(6).bg(t.raised).text_color(r.error ? RED : t.foreground).child(r.text));
    } else if (r) {
      const rows = r.rows;
      const width = (i) => Math.min(240, Math.max(60, 14 + 7.4 * Math.max(r.cols[i].length, ...rows.slice(0, 50).map((f) => cell(f[i]).length))));
      const row = (f, i, isHeader) => h_flex().flex_none().h(26).items_center().px(8).gap(12).bg(isHeader ? t.raised : i % 2 ? "#20233a" : "#1b1d2b")
        .children(r.cols.map((c, j) => div().flex_none().w(width(j)).truncate().text_color(isHeader ? t.muted : cell(f[j]) === "NULL" ? t.dim : t.foreground).child(isHeader ? c : cell(f[j]))));
      root.child(div().id("dbx-table-x").flex_1().min_h(0).overflow_x_scrollbar().rounded(6).border_1().border_color(t.border)
        .child(v_flex().id("dbx-table").h_full().overflow_y_scrollbar().child(row(null, 0, true)).children(rows.map((f, i) => row(f, i, false)))));
      root.child(div().flex_none().text_size(11).text_color(t.dim).child(`${r.total} rows${r.total > MAX_ROWS ? ` (showing ${MAX_ROWS})` : ""}`));
    }
    return root;
  }
}
