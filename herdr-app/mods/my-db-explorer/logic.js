// Pure logic of the DB explorer (no gpui or herdr): connections, statement classification and mysql output.
// The password NEVER goes through here: the shell script itself reads it (MYSQL_PWD) at execution time.

export const MAX_ROWS = 200;
const READ_WORDS = new Set(["select", "show", "describe", "desc", "explain"]);

// Same awk parsing as ~/.claude/mcp/mysql-mcp.sh. $1 connection, $2 SQL, $3 file, $4 binary.
const RUN_SCRIPT = [
  'eval "$(awk -v s="##### $1 #####" \'$0==s{f=1;next} /^#####/{f=0} /^$/{f=0} f&&/^DB[A-Z]+=/{print}\' "${3:-$HOME/conexionesLocal}")"',
  'MYSQL_PWD="$DBPASSWORD" exec "$4" -B --connect-timeout=10 -h "$DBHOST" -u "$DBUSERNAME" "$DBNAME" -e "$2"',
].join("\n");
// Only the section names: the file holds passwords and they aren't read here.
const LIST_SCRIPT = 'awk \'/^##### .* #####$/{sub(/^##### /,"");sub(/ #####$/,"");print}\' "${1:-$HOME/conexionesLocal}"';

// [command, args] for exec(). No password in argv: only connection, SQL and paths.
export const mysqlArgv = (connection, sql, { fichero: file = "", mysql = "/usr/bin/mysql" } = {}) =>
  ["sh", ["-c", RUN_SCRIPT, "sh", connection, sql, file, mysql]];
export const connectionsArgv = ({ fichero: file = "" } = {}) => ["sh", ["-c", LIST_SCRIPT, "sh", file]];

export const parseNames = (stdout) => [...new Set((stdout ?? "").split("\n").map((l) => l.trim()).filter(Boolean))];

// Splits the SQL into statements on `;` outside quotes and comments. Each one: text without comments and its version
// with string contents blanked (to search for words without false positives).
export function statements(sql) {
  const res = [];
  let txt = "", masked = "";
  const close = () => { if (txt.trim()) res.push({ text: txt.trim(), masked: masked.trim() }); txt = ""; masked = ""; };
  const s = sql ?? "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i], n = s[i + 1];
    if (c === "'" || c === '"' || c === "`") {
      let j = i + 1;
      while (j < s.length && s[j] !== c) j += s[j] === "\\" && c !== "`" ? 2 : 1;
      const lit = s.slice(i, j + 1);
      txt += lit; masked += c + " ".repeat(Math.max(0, lit.length - 2)) + (lit.length > 1 ? c : "");
      i = j;
    } else if ((c === "-" && n === "-" && /[\s]|^$/.test(s[i + 2] ?? "")) || c === "#") {
      while (i < s.length && s[i] !== "\n") i++;
      txt += " "; masked += " ";
    } else if (c === "/" && n === "*" && s[i + 2] !== "!") {
      const f = s.indexOf("*/", i + 2);
      i = f < 0 ? s.length : f + 1;
      txt += " "; masked += " ";
    } else if (c === ";") close();
    else { txt += c; masked += c; }
  }
  close();
  return res;
}

// { readOnly, statements: [{text, type, readOnly, noWhere}] }. readOnly = all statements are reads.
export function classify(sql) {
  const ss = statements(sql).map(({ text, masked }) => {
    const type = (masked.match(/^[a-zA-Z]+/)?.[0] ?? "").toLowerCase();
    const writes = /\binto\s+(outfile|dumpfile)\b/i.test(masked);
    return {
      text, type,
      readOnly: READ_WORDS.has(type) && !writes,
      noWhere: (type === "update" || type === "delete") && !/\bwhere\b/i.test(masked),
    };
  });
  return { readOnly: ss.length > 0 && ss.every((x) => x.readOnly), statements: ss };
}

const unescapeValue = (v) => (v === "NULL" ? null : v.replace(/\\([tn0\\])/g, (_m, c) => (c === "t" ? "\t" : c === "n" ? "\n" : c === "0" ? "\0" : "\\")));

// `mysql -B` output: first line header, values separated by tab. {cols, rows (arrays), total}.
export function parseOutput(stdout, max = MAX_ROWS) {
  const lines = (stdout ?? "").split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  if (!lines.length) return { cols: [], rows: [], total: 0 };
  const cols = lines[0].split("\t");
  const rows = lines.slice(1, 1 + max).map((l) => l.split("\t").map(unescapeValue));
  return { cols, rows, total: lines.length - 1 };
}

export const parseTables = (stdout) => parseOutput(stdout, Infinity).rows.map((f) => f[0]);
export const filterTables = (tableList, q) => { const x = (q ?? "").trim().toLowerCase(); return x ? tableList.filter((t) => t.toLowerCase().includes(x)) : tableList; };
export const selectTableSql = (t) => `SELECT * FROM \`${t.replace(/`/g, "``")}\` LIMIT 50`;

// --- Editing ~/conexionesLocal (only the touched section; the rest of the file is left intact) ---
// $1 file, $2 name, $3 host, $4 user, $5 password, $6 database, $7 save|del. The values arrive as positional
// arguments and are passed to awk through ENVIRON: they are never interpolated into the script. Empty password = keep the current one.
// Values with special characters are written in single quotes (the reader evals the DB*= lines).
const WRITE_SCRIPT = String.raw`f="$1"; [ -n "$f" ] || f="$HOME/conexionesLocal"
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
const TEST_SCRIPT = 'MYSQL_PWD="$3" exec "$5" -B --connect-timeout=10 -h "$1" -u "$2" "$4" -e "SELECT 1"';

export const saveArgv = (c, { fichero: file = "" } = {}) =>
  ["sh", ["-c", WRITE_SCRIPT, "sh", file, c.name, c.host, c.user, c.password ?? "", c.database, "save"]];
export const deleteArgv = (name, { fichero: file = "" } = {}) =>
  ["sh", ["-c", WRITE_SCRIPT, "sh", file, name, "", "", "", "", "del"]];
export const testArgv = (c, { mysql = "/usr/bin/mysql" } = {}) =>
  ["sh", ["-c", TEST_SCRIPT, "sh", c.host, c.user, c.password ?? "", c.database, mysql]];

// Error (text) or null. No line breaks or «#####» in anything; the password only without line breaks.
export function validate(c) {
  for (const [k, et] of [["name", "Name"], ["host", "Host"], ["user", "User"], ["database", "Database"]]) {
    const v = c[k] ?? "";
    if (!v.trim()) return `${et} is required`;
    if (/[\r\n]/.test(v) || v.includes("#####")) return `${et} cannot contain line breaks or #####`;
  }
  if (/[\r\n\0]/.test(c.password ?? "")) return "The password cannot contain line breaks";
  return null;
}

// Host, user and database of a connection to edit it (one per line). The password stays in the shell: it isn't printed.
const DETAIL = [
  'eval "$(awk -v s="##### $1 #####" \'$0==s{f=1;next} /^#####/{f=0} /^$/{f=0} f&&/^DB[A-Z]+=/{print}\' "${2:-$HOME/conexionesLocal}")"',
  "printf '%s\\n%s\\n%s\\n' \"$DBHOST\" \"$DBUSERNAME\" \"$DBNAME\"",
].join("\n");
export const detailArgv = (name, { fichero: file = "" } = {}) => ["sh", ["-c", DETAIL, "sh", name, file]];
export const parseDetail = (stdout) => { const [host = "", user = "", database = ""] = (stdout ?? "").split("\n"); return { host, user, database }; };
