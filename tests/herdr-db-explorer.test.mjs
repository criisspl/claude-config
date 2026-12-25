import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, chmodSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
const L = await import(new URL("../herdr-app/mods/my-db-explorer/logic.js", import.meta.url).href);

test("classify: lowercase SELECT with leading comments is a read", () => {
  assert.equal(L.classify("select 1").readOnly, true);
  assert.equal(L.classify("-- hello\n/* x */ # y\n  Select * from t").readOnly, true);
  for (const q of ["SHOW TABLES", "describe t", "EXPLAIN select 1", "desc t"]) assert.equal(L.classify(q).readOnly, true, q);
});

test("classify: writes ask for confirmation", () => {
  for (const q of ["insert into t values (1)", "UPDATE t SET a=1 WHERE id=2", "drop table t", "/* select */ delete from t", "SET @a=1", "/*!50000 DELETE FROM t*/", "select * from t into outfile '/tmp/x'", ""])
    assert.equal(L.classify(q).readOnly, false, q);
});

test("classify: UPDATE/DELETE without WHERE is detected, with WHERE is not; WHERE inside a string or comment does not count", () => {
  assert.equal(L.classify("UPDATE t SET a=1").statements[0].noWhere, true);
  assert.equal(L.classify("delete from t").statements[0].noWhere, true);
  assert.equal(L.classify("UPDATE t SET a=1 where id=1").statements[0].noWhere, false);
  assert.equal(L.classify("UPDATE t SET a='where'").statements[0].noWhere, true);
  assert.equal(L.classify("DELETE FROM t -- where id=1").statements[0].noWhere, true);
  assert.equal(L.classify("select * from t").statements[0].noWhere, false);
});

test("classify: several statements; if any is not a read, the whole is not a read", () => {
  assert.equal(L.classify("select 1; select 2;").readOnly, true);
  const c = L.classify("select 1; delete from t; select 3");
  assert.equal(c.readOnly, false);
  assert.equal(c.statements.length, 3);
  assert.equal(c.statements[1].noWhere, true);
  assert.equal(L.classify("select ';' ; select 2").statements.length, 2);
  assert.equal(L.classify("select 'a;b'").statements.length, 1);
});

test("parseOutput: header, NULL, escapes and 200-row cap", () => {
  const r = L.parseOutput("id\tn\n1\tNULL\n2\ta\\tb\\nc\n");
  assert.deepEqual(r.cols, ["id", "n"]);
  assert.deepEqual(r.rows, [["1", null], ["2", "a\tb\nc"]]);
  const big = "x\n" + Array.from({ length: 500 }, (_, i) => i).join("\n");
  const g = L.parseOutput(big);
  assert.equal(g.rows.length, 200);
  assert.equal(g.total, 500);
  assert.deepEqual(L.parseOutput(""), { cols: [], rows: [], total: 0 });
});

test("tables: parsing, filter and SELECT with LIMIT 50", () => {
  const ts = L.parseTables("Tables_in_db\nusers\norders\n");
  assert.deepEqual(ts, ["users", "orders"]);
  assert.deepEqual(L.filterTables(ts, "ORD"), ["orders"]);
  assert.equal(L.selectTableSql("users"), "SELECT * FROM `users` LIMIT 50");
  assert.equal(L.selectTableSql("a`b"), "SELECT * FROM `a``b` LIMIT 50");
});

test("parseNames: sections without duplicates", () => {
  assert.deepEqual(L.parseNames("QA\nPRO SLAVE\n\nQA\n"), ["QA", "PRO SLAVE"]);
});

test("the password never appears in argv: mysql only sees it through MYSQL_PWD (fake file and mysql)", () => {
  const dir = mkdtempSync(join(tmpdir(), "dbx-"));
  const SECRET_KEY = "fake-password-9f3a";
  const file = join(dir, "conexiones");
  writeFileSync(file, `##### OTHER #####\nDBHOST=h2\nDBUSERNAME=u2\nDBPASSWORD=nope\nDBNAME=d2\n\n##### QA #####\nDBHOST=host-qa\nDBUSERNAME=usr\nDBPASSWORD=${SECRET_KEY}\nDBNAME=bd\n`);
  const fake = join(dir, "mysql");
  writeFileSync(fake, '#!/bin/sh\necho "pwd=$MYSQL_PWD"\necho "args=$*"\n');
  chmodSync(fake, 0o755);

  const [cmd, args] = L.mysqlArgv("QA", "SELECT 1", { fichero: file, mysql: fake });
  assert.ok(!JSON.stringify([cmd, args]).includes(SECRET_KEY));
  const out = execFileSync(cmd, args, { encoding: "utf8" });
  assert.match(out, new RegExp(`pwd=${SECRET_KEY}`));          // arrives through the environment
  const mysqlArgs = out.split("args=")[1];
  assert.ok(!mysqlArgs.includes(SECRET_KEY));                   // not through mysql argv
  assert.match(mysqlArgs, /-h host-qa -u usr bd -e SELECT 1/);

  const [c2, a2] = L.connectionsArgv({ fichero: file });
  assert.ok(!JSON.stringify([c2, a2]).includes(SECRET_KEY));
  const names = L.parseNames(execFileSync(c2, a2, { encoding: "utf8" }));
  assert.deepEqual(names, ["OTHER", "QA"]);
  assert.ok(!names.join().includes(SECRET_KEY));
});

// --- Editing connections: always on a temporary file, never ~/conexionesLocal ---
const tmpFile = (txt) => {
  const f = join(mkdtempSync(join(tmpdir(), "dbx-")), "conexiones");
  writeFileSync(f, txt);
  return f;
};
const runCommand = ([c, a]) => execFileSync(c, a, { encoding: "utf8" });
const readText = (f) => readFileSync(f, "utf8");
const BASE = "##### UNO #####\nDBHOST=h1\nDBUSERNAME=u1\nDBPASSWORD=p1\nDBNAME=d1\n\n##### DOS #####\nDBHOST=h2\nDBUSERNAME=u2\nDBPASSWORD=p2\nDBNAME=d2\n";

test("save: an existing section is rewritten, the rest untouched, with .bak and 600", () => {
  const f = tmpFile(BASE);
  runCommand(L.saveArgv({ name: "UNO", host: "nuevo", user: "uu", password: "", database: "dd" }, { fichero: f }));
  assert.equal(readText(f), BASE.replace("DBHOST=h1", "DBHOST=nuevo").replace("DBUSERNAME=u1", "DBUSERNAME=uu").replace("DBNAME=d1", "DBNAME=dd"));
  assert.equal(readText(f + ".bak"), BASE);
  assert.equal(statSync(f).mode & 0o777, 0o600);
});

test("save: a new password replaces; an empty one keeps the old one", () => {
  const f = tmpFile(BASE);
  runCommand(L.saveArgv({ name: "DOS", host: "h2", user: "u2", password: "nueva", database: "d2" }, { fichero: f }));
  assert.match(readText(f), /##### DOS #####\nDBHOST=h2\nDBUSERNAME=u2\nDBPASSWORD=nueva\nDBNAME=d2\n/);
  runCommand(L.saveArgv({ name: "DOS", host: "h3", user: "u2", password: "", database: "d2" }, { fichero: f }));
  assert.match(readText(f), /DBHOST=h3\nDBUSERNAME=u2\nDBPASSWORD=nueva\n/);
});

test("save: a new section is appended at the end", () => {
  const f = tmpFile(BASE);
  runCommand(L.saveArgv({ name: "PRO WRITE", host: "hp", user: "up", password: "cp", database: "dp" }, { fichero: f }));
  assert.equal(readText(f), BASE + "\n##### PRO WRITE #####\nDBHOST=hp\nDBUSERNAME=up\nDBPASSWORD=cp\nDBNAME=dp\n");
});

test("save: a missing file is created; values with quotes, $ and spaces survive eval", () => {
  const f = join(mkdtempSync(join(tmpdir(), "dbx-")), "nuevo");
  const password = `a'b "c" $HOME \\n \`x\``;
  runCommand(L.saveArgv({ name: "X", host: "h", user: "u", password, database: "d" }, { fichero: f }));
  const outText = execFileSync("sh", ["-c", 'eval "$(awk \'$0=="##### X #####"{f=1;next} /^$/{f=0} f\' "$1")"; printf %s "$DBPASSWORD"', "sh", f], { encoding: "utf8" });
  assert.equal(outText, password);
});

test("deleteConnection: removes the whole section and keeps the rest", () => {
  const f = tmpFile(BASE);
  runCommand(L.deleteArgv("UNO", { fichero: f }));
  assert.equal(readText(f), "##### DOS #####\nDBHOST=h2\nDBUSERNAME=u2\nDBPASSWORD=p2\nDBNAME=d2\n");
  assert.equal(readText(f + ".bak"), BASE);
  const g = tmpFile(BASE);
  runCommand(L.deleteArgv("DOS", { fichero: g }));
  assert.equal(readText(g), "##### UNO #####\nDBHOST=h1\nDBUSERNAME=u1\nDBPASSWORD=p1\nDBNAME=d1\n\n");
});

test("save: a name with shell/awk metacharacters is not interpreted", () => {
  const f = tmpFile(BASE);
  runCommand(L.saveArgv({ name: "a$(touch /tmp/dbx-pwn)\"b", host: "h", user: "u", password: "c", database: "d" }, { fichero: f }));
  assert.match(readText(f), /##### a\$\(touch \/tmp\/dbx-pwn\)"b #####/);
});

test("validate: rejects empty values, line breaks and #####", () => {
  const ok = { name: "N", host: "h", user: "u", password: "", database: "d" };
  assert.equal(L.validate(ok), null);
  for (const k of ["name", "host", "user", "database"]) {
    assert.ok(L.validate({ ...ok, [k]: "" }), k);
    assert.ok(L.validate({ ...ok, [k]: "a\nb" }), k);
    assert.ok(L.validate({ ...ok, [k]: "a ##### b" }), k);
  }
  assert.ok(L.validate({ ...ok, password: "a\nb" }));
});

test("testArgv: the password goes in a positional argument, not in the script", () => {
  const [, a] = L.testArgv({ host: "h", user: "u", password: "secret", database: "d" });
  assert.ok(!a[1].includes("secret"));
  assert.equal(a[5], "secret");
});

test("detailArgv: returns host/user/database and never the password", () => {
  const f = tmpFile(BASE);
  const outText = runCommand(L.detailArgv("DOS", { fichero: f }));
  assert.deepEqual(L.parseDetail(outText), { host: "h2", user: "u2", database: "d2" });
  assert.ok(!outText.includes("p2"));
});
