// claude-config TUI: state, keys and drawing. No Node or terminal: the same screen runs in the
// console (lib/terminal.mjs) and on the presentation page. A line is a list of [text, style] chunks.
import { withRequirements } from "./requirements.mjs";

export const TABS = ["Packs", "Status", "Library", "What's new"];

/**
 * data: { project, version, cat, lock, detected, modified, library: [{ type, name, text }], news: [line] }
 * With no lock (new project) the detected packs start checked.
 */
export function createState(data) {
  const selected = (data.lock?.paquetes ?? data.detected).filter((id) => data.cat[id]);
  return { data, tab: 0, cursor: 0, selected, confirm: false, result: null };
}

const installed = (e) => e.data.lock?.paquetes ?? [];
const chosen = (e) => withRequirements(e.selected, e.data.cat);

/** Chosen packs that require `id` (which is why it can't be unchecked). */
const requiredBy = (e, id) => chosen(e).filter((x) => x !== id && withRequirements([x], e.data.cat).includes(id));

export function changes(e) {
  const [before, now] = [installed(e), chosen(e)];
  return { added: now.filter((id) => !before.includes(id)), removed: before.filter((id) => !now.includes(id)) };
}

/** There is something to apply: pack changes, project not set up or outdated version. */
export function hasPending(e) {
  const { added, removed } = changes(e);
  return !e.data.lock || added.length > 0 || removed.length > 0 || e.data.lock.version !== e.data.version;
}

/** Rows left for the content, minus header, tabs and footer. */
const bodyHeight = (rows) => Math.max(1, rows - 5);

/** Cursor limit: in Packs, the last row; elsewhere, the scroll offset that shows the end. */
function limit(e, { cols, rows }) {
  if (e.tab === 0) return Object.keys(e.data.cat).length - 1;
  return Math.max(0, content(e, cols).length - bodyHeight(rows));
}

/** Applies a key on a screen of size `size`. Returns [state, action]; action: null, { tipo: "quit" | "update" } or { tipo: "install", ids }. */
export function handleKey(e, t, size = { cols: 80, rows: 24 }) {
  if (t === "ctrl+c" || (t === "q" && !e.confirm)) return [e, { type: "quit" }];
  if (e.result) return [{ ...e, result: null }, null];
  if (e.confirm) {
    if (t === "enter" || t === "y" || t === "s") return [{ ...e, confirm: false }, e.confirm === "update" ? { type: "update" } : { type: "install", ids: chosen(e) }];
    if (t === "esc" || t === "n" || t === "q") return [{ ...e, confirm: false }, null];
    return [e, null];
  }
  const goTo = (n) => [{ ...e, tab: (n + TABS.length) % TABS.length, cursor: 0 }, null];
  const move = (n) => [{ ...e, cursor: Math.max(0, Math.min(limit(e, size), e.cursor + n)) }, null];
  if (t === "tab" || t === "right") return goTo(e.tab + 1);
  if (t === "shift+tab" || t === "left") return goTo(e.tab - 1);
  if (/^[1-4]$/.test(t)) return goTo(Number(t) - 1);
  if (t === "up" || t === "k") return move(-1);
  if (t === "down" || t === "j") return move(1);
  if (t === "pageup") return move(-10);
  if (t === "pagedown") return move(10);
  if (t === "u") {
    const { added, removed } = changes(e);
    return e.data.lock && added.length + removed.length ? [{ ...e, confirm: "update" }, null] : [e, { type: "update" }];
  }
  if (e.tab !== 0) return [e, null];
  if (t === "space") {
    const id = Object.keys(e.data.cat)[e.cursor];
    if (!chosen(e).includes(id)) return [{ ...e, selected: [...e.selected, id] }, null];
    if (requiredBy(e, id).length) return [e, null];
    return [{ ...e, selected: e.selected.filter((x) => x !== id) }, null];
  }
  if (t === "d") return [{ ...e, selected: [...new Set([...e.selected, ...e.data.detected])] }, null];
  if (t === "enter" && hasPending(e)) return [{ ...e, confirm: "install" }, null];
  return [e, null];
}

const lineLength = (line) => line.reduce((n, [t]) => n + [...t].length, 0);

/** Trims a line to `cols` columns, with … if it doesn't fit. */
function clip(line, cols) {
  if (lineLength(line) <= cols) return line;
  const res = [];
  let left = cols - 1;
  for (const [t, c] of line) {
    const chars = [...t];
    if (chars.length >= left) {
      res.push([chars.slice(0, left).join("") + "…", c]);
      break;
    }
    res.push([t, c]);
    left -= chars.length;
  }
  return res;
}

/** Splits text into lines of at most `width` columns, without breaking words that fit. */
function wrap(text, width) {
  const res = [""];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = res[res.length - 1];
    if (last && [...last].length + 1 + [...word].length > width) res.push(word);
    else res[res.length - 1] = last ? `${last} ${word}` : word;
  }
  return res;
}

function packRow(e, id, i) {
  const checked = chosen(e).includes(id);
  const { added, removed } = changes(e);
  const style = added.includes(id) ? "ok" : removed.includes(id) ? "bad" : checked ? "" : "dim";
  const requirers = checked ? requiredBy(e, id) : [];
  const note = requirers.length ? `required by ${requirers.join(", ")}` : e.data.detected.includes(id) && !checked ? "detected" : "";
  return [
    [i === e.cursor ? "› " : "  ", "accent"],
    [checked ? "[✓] " : "[ ] ", style],
    [id.padEnd(20), i === e.cursor ? "strong" : style],
    ...(note ? [[`${note} · `, "warning"]] : []),
    [e.data.cat[id].descripcion, "dim"],
  ];
}

/** Content of the read-only tabs (all but Packs). `cols` only affects line wrapping. */
function content(e, cols) {
  const d = e.data;
  if (e.tab === 1) {
    const row = (k, v, c = "") => [[`${k.padEnd(14)}`, "dim"], [v, c]];
    if (!d.lock) return [row("Project", d.project), row("Library", `v${d.version}`), [], [["This project doesn't use claude-config yet.", "warning"]], [["Pick its packs in tab 1 and press enter.", ""]]];
    const missing = d.detected.filter((id) => !d.lock.paquetes.includes(id));
    const outdated = d.lock.version !== d.version;
    return [
      row("Project", d.project),
      row("Version", `v${d.lock.version}${outdated ? ` (the library is at v${d.version})` : " (up to date with the library)"}`, outdated ? "warning" : "ok"),
      row("Packs", d.lock.paquetes.join(", ") || "none"),
      row("Not installed", missing.length ? `${missing.join(", ")} (detected)` : "nothing detected", missing.length ? "warning" : ""),
      [],
      [[d.modified.length ? "Files you changed by hand (not overwritten):" : "You haven't changed any installed file by hand.", ""]],
      ...d.modified.map((f) => [["  " + f, "warning"]]),
    ];
  }
  if (e.tab === 2) {
    return d.library.flatMap(({ type, name, text }, i, all) => {
      const lines = wrap(text, Math.max(20, cols - 24));
      const rows = lines.map((l, k) => [[k ? "".padEnd(22) : `  ${name}`.padEnd(22), "strong"], [l, "dim"]]);
      const header = type === all[i - 1]?.type ? [] : [...(i ? [[]] : []), [[type, "accent"]]];
      return [...header, ...rows];
    });
  }
  return d.news.flatMap((l) => {
    if (l.startsWith("## ")) return [[[`v${l.slice(3)}`, "accent"]]];
    const bullet = l.startsWith("- ");
    return wrap(bullet ? l.slice(2) : l, Math.max(20, cols - 4)).map((x, k) => [[bullet ? (k ? "  " : "· ") : "", "accent"], [x.replace(/`/g, ""), ""]]);
  });
}

/** Window of `height` rows that always keeps the cursor in view. */
function viewport(rows, cursor, height) {
  const since = Math.max(0, Math.min(cursor - Math.floor(height / 2), rows.length - height));
  return rows.slice(since, since + height);
}

/** Installation report: if it doesn't fit, warnings go before the rest. */
function summary(lines, height) {
  const isWarning = (l) => /^\s*[⚠✗]/.test(l);
  const space = Math.max(1, height - 2);
  let shown = lines;
  if (lines.length > space) {
    const sorted = [...lines.filter(isWarning), ...lines.filter((l) => !isWarning(l))];
    shown = [...sorted.slice(0, space - 1), `… and ${sorted.length - space + 1} more lines`];
  }
  return [...shown.map((l) => [[l, l.startsWith("✗") ? "bad" : isWarning(l) ? "warning" : ""]]), [], [["Press any key to continue.", "dim"]]].slice(0, height);
}

function body(e, cols, height) {
  if (e.result) return summary(e.result, height);
  if (e.confirm === "update") return [[["Update without applying the changes you checked?", "strong"]], [], [["They would be lost. Go back and press enter to apply them first.", "dim"]]];
  if (e.confirm) {
    const { added, removed } = changes(e);
    const { lock, version } = e.data;
    return [
      [[lock ? "Apply these changes?" : "Install claude-config in this project?", "strong"]],
      [],
      ...(added.length ? [[["  + ", "ok"], [added.join(", "), "ok"]]] : []),
      ...(removed.length ? [[["  - ", "bad"], [removed.join(", "), "bad"]]] : []),
      ...(lock && lock.version !== version ? [[["  ↑ ", "warning"], [`from v${lock.version} to v${version}`, "warning"]]] : []),
      [],
      [["What you changed by hand is neither overwritten nor deleted.", "dim"]],
    ];
  }
  if (e.tab === 0) return viewport(Object.keys(e.data.cat).map((id, i) => packRow(e, id, i)), e.cursor, height);
  const rows = content(e, cols);
  const since = Math.max(0, Math.min(e.cursor, rows.length - height));
  return rows.slice(since, since + height);
}

function footer(e) {
  if (e.result) return "";
  if (e.confirm) return `enter ${e.confirm === "update" ? "update" : "apply"}   esc back`;
  if (e.tab !== 0) return "q quit   tab switch   ↑↓ move   u update";
  return `q quit   ${hasPending(e) ? "enter apply   " : ""}space check   tab switch   d detected`;
}

/** Full screen: exactly `rows` lines of at most `cols` columns. */
export function draw(e, cols, rows) {
  const { added, removed } = changes(e);
  const total = added.length + removed.length;
  const tabBar = TABS.flatMap((p, i) => [[` ${i + 1} ${p} `, i === e.tab ? "active" : "dim"], [" ", ""]]);
  const height = bodyHeight(rows);
  const middle = body(e, cols, height);
  const warning = e.confirm || e.result || !total ? [] : [[`${total} unapplied ${total === 1 ? "change" : "changes"}   `, "warning"]];
  return [
    [["claude-config ", "strong"], [`v${e.data.version}  `, "dim"], [e.data.project, "dim"]],
    tabBar,
    [],
    ...middle,
    ...Array.from({ length: Math.max(0, height - middle.length) }, () => []),
    [],
    [...warning, [footer(e), "dim"]],
  ]
    .slice(0, rows)
    .map((l) => clip(l, cols));
}
