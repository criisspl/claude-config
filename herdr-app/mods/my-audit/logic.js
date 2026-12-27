// Pure logic of my-audit (no Herdr API): parsing of ultima.json / historial.jsonl, sorting, scales and trend.
// Tested by tests/herdr-audit.test.mjs. File contract: <repo>/.claude/auditoria/ (written by /audit).

export const SEVERITIES = ["critica", "alta", "media", "baja"];
export const SEV_COLOR = { critica: "#ef5350", alta: "#f0883e", media: "#e5c23a", baja: "#8a8fa3" };
export const SEV_NAMES = { critica: "Critical", alta: "High", media: "Medium", baja: "Low" };
export const TYPES = ["dependencia", "codigo", "secreto"];
export const TYPE_NAMES = { dependencia: "Dependencies", codigo: "Code", secreto: "Secrets" };

const num = (x) => (Number.isFinite(Number(x)) && Number(x) > 0 ? Math.floor(Number(x)) : 0);
const asObject = (x) => (x && typeof x === "object" && !Array.isArray(x) ? x : {});
const count = (obj, keys) => Object.fromEntries(keys.map((k) => [k, num(obj[k])]));

// ultima.json → normalized object, or null if missing, corrupt or not an object.
export function parseLatest(text) {
  let d;
  try { d = JSON.parse(text); } catch { return null; }
  if (!d || typeof d !== "object" || Array.isArray(d)) return null;
  const findings = (Array.isArray(d.hallazgos) ? d.hallazgos : []).filter((h) => h && typeof h === "object" && !Array.isArray(h));
  const active = findings.filter((h) => !h.descartado);
  const summary = count(asObject(d.resumen), SEVERITIES);
  if (!d.resumen) for (const h of active) if (summary[h.severidad] !== undefined) summary[h.severidad]++;
  const byType = count(asObject(d.por_tipo), TYPES);
  if (!d.por_tipo) for (const h of active) if (byType[h.tipo] !== undefined) byType[h.tipo]++;
  return {
    ts: typeof d.ts === "string" ? d.ts : null,
    proyecto: typeof d.proyecto === "string" ? d.proyecto : "",
    rama: typeof d.rama === "string" ? d.rama : "",
    herramientas: asObject(d.herramientas),
    resumen: summary, por_tipo: byType, hallazgos: findings,
  };
}

// historial.jsonl → [{ts, resumen, total}] in file order; broken lines are skipped.
export function parseHistory(text) {
  const out = [];
  for (const line of (text ?? "").split("\n")) {
    if (!line.trim()) continue;
    let d;
    try { d = JSON.parse(line); } catch { continue; }
    if (!d || typeof d !== "object" || Array.isArray(d)) continue;
    const summary = count(asObject(d.resumen), SEVERITIES);
    const sum = SEVERITIES.reduce((a, s) => a + summary[s], 0);
    out.push({ ts: typeof d.ts === "string" ? d.ts : null, resumen: summary, total: d.total === undefined ? sum : num(d.total) });
  }
  return out;
}

// Most severe first; same severity, by title. The ones /audit discarded go last.
export function sortFindings(hs) {
  const r = (h) => { const i = SEVERITIES.indexOf(h.severidad); return i < 0 ? SEVERITIES.length : i; };
  return [...hs].sort((a, b) => Boolean(a.descartado) - Boolean(b.descartado) || r(a) - r(b) || String(a.titulo ?? "").localeCompare(String(b.titulo ?? "")));
}

// Width in px of a bar: proportional to the maximum; a value > 0 never disappears (at least 3 px).
export function barWidth(value, max, width) {
  if (!(value > 0) || !(max > 0)) return 0;
  return Math.max(3, Math.round((value / max) * width));
}

// Heights of the segments of a stacked column (critical on top). Same 2 px minimum per non-empty segment.
export function stackedSegments(summary, maxTotal, height) {
  return SEVERITIES.filter((s) => summary[s] > 0).map((s) => ({ sev: s, height: Math.max(2, Math.round((summary[s] / maxTotal) * height)) }));
}

export const lastRuns = (hist, n = 12) => hist.slice(-n);

// Total of the last run compared with the previous one. null if there are fewer than two.
export function trend(hist) {
  if (hist.length < 2) return null;
  const delta = hist[hist.length - 1].total - hist[hist.length - 2].total;
  return { delta, arrow: delta > 0 ? "↑" : delta < 0 ? "↓" : "=" };
}

export function toolsByStatus(h) {
  const out = { ok: [], unavailable: [], error: [] };
  for (const [name, state] of Object.entries(asObject(h))) {
    if (state === "ok") out.ok.push(name);
    else if (state === "no-disponible") out.unavailable.push(name);
    else out.error.push(name);
  }
  return out;
}

// package@version or file:line
export function findingPlace(h) {
  if (h.paquete) return h.version ? `${h.paquete}@${h.version}` : String(h.paquete);
  if (h.fichero) return h.linea ? `${h.fichero}:${h.linea}` : String(h.fichero);
  return "";
}

export function findingFix(h) {
  const a = h.arreglo;
  if (!a || typeof a !== "object") return "";
  if (a.descripcion) return String(a.descripcion);
  return a.version_fija ? `update to ${a.version_fija}` : "";
}

// Second line of a row: why it was discarded, or the fix
export function findingNote(h) {
  if (h.descartado) {
    const { motivo, lugares } = h.descartado;
    return `discarded${motivo ? `: ${motivo}` : ""}${Array.isArray(lugares) ? ` (${lugares.join(", ")})` : ""}`;
  }
  const fix = findingFix(h);
  return fix && `fix: ${fix}`;
}

// Text sent to the agent; the id is limited to safe characters (no line breaks or spaces).
export const fixCommand = (id) => (/^[\w.:@\/#-]+$/.test(String(id ?? "")) ? `/audit fix ${id}` : null);
export const AUDIT_COMMAND = "/audit";

export function shortDate(ts) {
  const d = new Date(ts ?? "");
  if (Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
