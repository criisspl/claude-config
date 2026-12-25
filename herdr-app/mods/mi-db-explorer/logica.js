// Pure logic of the DB explorer (no gpui or herdr): connections, statement classification and mysql output.
// The password NEVER goes through here: the shell script itself reads it (MYSQL_PWD) at execution time.

export const MAX_FILAS = 200;
const LECTURA = new Set(["select", "show", "describe", "desc", "explain"]);

// Same awk parsing as ~/.claude/mcp/mysql-mcp.sh. $1 connection, $2 SQL, $3 file, $4 binary.
const EJECUTAR = [
  'eval "$(awk -v s="##### $1 #####" \'$0==s{f=1;next} /^#####/{f=0} /^$/{f=0} f&&/^DB[A-Z]+=/{print}\' "${3:-$HOME/conexionesLocal}")"',
  'MYSQL_PWD="$DBPASSWORD" exec "$4" -B --connect-timeout=10 -h "$DBHOST" -u "$DBUSERNAME" "$DBNAME" -e "$2"',
].join("\n");
// Only the section names: the file holds passwords and they aren't read here.
const LISTAR = 'awk \'/^##### .* #####$/{sub(/^##### /,"");sub(/ #####$/,"");print}\' "${1:-$HOME/conexionesLocal}"';

// [command, args] for exec(). No password in argv: only connection, SQL and paths.
export const argvMysql = (conexion, sql, { fichero = "", mysql = "/usr/bin/mysql" } = {}) =>
  ["sh", ["-c", EJECUTAR, "sh", conexion, sql, fichero, mysql]];
export const argvConexiones = ({ fichero = "" } = {}) => ["sh", ["-c", LISTAR, "sh", fichero]];

export const parseNombres = (stdout) => [...new Set((stdout ?? "").split("\n").map((l) => l.trim()).filter(Boolean))];

// Splits the SQL into statements on `;` outside quotes and comments. Each one: text without comments and its version
// with string contents blanked (to search for words without false positives).
export function sentencias(sql) {
  const res = [];
  let txt = "", masc = "";
  const cerrar = () => { if (txt.trim()) res.push({ texto: txt.trim(), masc: masc.trim() }); txt = ""; masc = ""; };
  const s = sql ?? "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i], n = s[i + 1];
    if (c === "'" || c === '"' || c === "`") {
      let j = i + 1;
      while (j < s.length && s[j] !== c) j += s[j] === "\\" && c !== "`" ? 2 : 1;
      const lit = s.slice(i, j + 1);
      txt += lit; masc += c + " ".repeat(Math.max(0, lit.length - 2)) + (lit.length > 1 ? c : "");
      i = j;
    } else if ((c === "-" && n === "-" && /[\s]|^$/.test(s[i + 2] ?? "")) || c === "#") {
      while (i < s.length && s[i] !== "\n") i++;
      txt += " "; masc += " ";
    } else if (c === "/" && n === "*" && s[i + 2] !== "!") {
      const f = s.indexOf("*/", i + 2);
      i = f < 0 ? s.length : f + 1;
      txt += " "; masc += " ";
    } else if (c === ";") cerrar();
    else { txt += c; masc += c; }
  }
  cerrar();
  return res;
}

// { lectura, sentencias: [{texto, tipo, lectura, sinWhere}] }. lectura = all statements are reads.
export function clasificar(sql) {
  const ss = sentencias(sql).map(({ texto, masc }) => {
    const tipo = (masc.match(/^[a-zA-Z]+/)?.[0] ?? "").toLowerCase();
    const escribe = /\binto\s+(outfile|dumpfile)\b/i.test(masc);
    return {
      texto, tipo,
      lectura: LECTURA.has(tipo) && !escribe,
      sinWhere: (tipo === "update" || tipo === "delete") && !/\bwhere\b/i.test(masc),
    };
  });
  return { lectura: ss.length > 0 && ss.every((x) => x.lectura), sentencias: ss };
}

const desescapar = (v) => (v === "NULL" ? null : v.replace(/\\([tn0\\])/g, (_m, c) => (c === "t" ? "\t" : c === "n" ? "\n" : c === "0" ? "\0" : "\\")));

// `mysql -B` output: first line header, values separated by tab. {cols, filas (arrays), total}.
export function parseSalida(stdout, max = MAX_FILAS) {
  const lineas = (stdout ?? "").split("\n");
  if (lineas[lineas.length - 1] === "") lineas.pop();
  if (!lineas.length) return { cols: [], filas: [], total: 0 };
  const cols = lineas[0].split("\t");
  const filas = lineas.slice(1, 1 + max).map((l) => l.split("\t").map(desescapar));
  return { cols, filas, total: lineas.length - 1 };
}

export const parseTablas = (stdout) => parseSalida(stdout, Infinity).filas.map((f) => f[0]);
export const filtrarTablas = (tablas, q) => { const x = (q ?? "").trim().toLowerCase(); return x ? tablas.filter((t) => t.toLowerCase().includes(x)) : tablas; };
export const selectTabla = (t) => `SELECT * FROM \`${t.replace(/`/g, "``")}\` LIMIT 50`;

// --- Editing ~/conexionesLocal (only the touched section; the rest of the file is left intact) ---
// $1 file, $2 name, $3 host, $4 user, $5 password, $6 database, $7 save|del. The values arrive as positional
// arguments and are passed to awk through ENVIRON: they are never interpolated into the script. Empty password = keep the current one.
// Values with special characters are written in single quotes (the reader evals the DB*= lines).
const ESCRIBIR = String.raw`f="$1"; [ -n "$f" ] || f="$HOME/conexionesLocal"
[ -f "$f" ] || : > "$f" || exit 1
cp -p "$f" "$f.bak" || exit 1
tmp="$(mktemp "$f.XXXXXX")" || exit 1
N="$2" H="$3" U="$4" P="$5" D="$6" M="$7" awk '
function q(v) { if (v ~ /^[A-Za-z0-9_.@:\/%+=,-]*$/) return v; gsub(/\047/, "\047\\\047\047", v); return "\047" v "\047" }
function out() {
  print s; print "DBHOST=" q(H); print "DBUSERNAME=" q(U)
  print (P != "" ? "DBPASSWORD=" q(P) : (old != "" ? old : "DBPASSWORD="))
  print "DBNAME=" q(D)
  for (i = 0; i < nother; i++) print other[i]
}
function flush() { if (!sec) return; sec = 0; if (M == "save") out() }
BEGIN { N = ENVIRON["N"]; H = ENVIRON["H"]; U = ENVIRON["U"]; P = ENVIRON["P"]; D = ENVIRON["D"]; M = ENVIRON["M"]; s = "##### " N " #####" }
{
  if (sec && ($0 == "" || /^#####/)) { flush(); if ($0 == "") { if (M == "save") { print; last = $0 } next } }
  if ($0 == s) { sec = 1; found = 1; old = ""; nother = 0; next }
  if (sec) { if (/^DBPASSWORD=/) old = $0; else if (!/^DB(HOST|USERNAME|NAME)=/) other[nother++] = $0; next }
  print; last = $0
}
END { flush(); if (!found && M == "save") { if (NR > 0 && last != "") print ""; out() } }
' "$f" > "$tmp" || { rm -f "$tmp"; exit 1; }
chmod 600 "$tmp" "$f.bak" && mv "$tmp" "$f"`;
// Test with the form data: $1 host, $2 user, $3 password (MYSQL_PWD), $4 database, $5 binary.
const PROBAR = 'MYSQL_PWD="$3" exec "$5" -B --connect-timeout=10 -h "$1" -u "$2" "$4" -e "SELECT 1"';

export const argvGuardar = (c, { fichero = "" } = {}) =>
  ["sh", ["-c", ESCRIBIR, "sh", fichero, c.nombre, c.host, c.usuario, c.clave ?? "", c.bbdd, "save"]];
export const argvBorrar = (nombre, { fichero = "" } = {}) =>
  ["sh", ["-c", ESCRIBIR, "sh", fichero, nombre, "", "", "", "", "del"]];
export const argvProbar = (c, { mysql = "/usr/bin/mysql" } = {}) =>
  ["sh", ["-c", PROBAR, "sh", c.host, c.usuario, c.clave ?? "", c.bbdd, mysql]];

// Error (text) or null. No line breaks or «#####» in anything; the password only without line breaks.
export function validar(c) {
  for (const [k, et] of [["nombre", "Name"], ["host", "Host"], ["usuario", "User"], ["bbdd", "Database"]]) {
    const v = c[k] ?? "";
    if (!v.trim()) return `${et} is required`;
    if (/[\r\n]/.test(v) || v.includes("#####")) return `${et} cannot contain line breaks or #####`;
  }
  if (/[\r\n\0]/.test(c.clave ?? "")) return "The password cannot contain line breaks";
  return null;
}

// Host, user and database of a connection to edit it (one per line). The password stays in the shell: it isn't printed.
const DETALLE = [
  'eval "$(awk -v s="##### $1 #####" \'$0==s{f=1;next} /^#####/{f=0} /^$/{f=0} f&&/^DB[A-Z]+=/{print}\' "${2:-$HOME/conexionesLocal}")"',
  "printf '%s\\n%s\\n%s\\n' \"$DBHOST\" \"$DBUSERNAME\" \"$DBNAME\"",
].join("\n");
export const argvDetalle = (nombre, { fichero = "" } = {}) => ["sh", ["-c", DETALLE, "sh", nombre, fichero]];
export const parseDetalle = (stdout) => { const [host = "", usuario = "", bbdd = ""] = (stdout ?? "").split("\n"); return { host, usuario, bbdd }; };
