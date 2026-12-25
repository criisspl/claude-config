import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, chmodSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
const L = await import(new URL("../herdr-app/mods/mi-db-explorer/logica.js", import.meta.url).href);

test("clasificar: lowercase SELECT with leading comments is a read", () => {
  assert.equal(L.clasificar("select 1").lectura, true);
  assert.equal(L.clasificar("-- hello\n/* x */ # y\n  Select * from t").lectura, true);
  for (const q of ["SHOW TABLES", "describe t", "EXPLAIN select 1", "desc t"]) assert.equal(L.clasificar(q).lectura, true, q);
});

test("clasificar: writes ask for confirmation", () => {
  for (const q of ["insert into t values (1)", "UPDATE t SET a=1 WHERE id=2", "drop table t", "/* select */ delete from t", "SET @a=1", "/*!50000 DELETE FROM t*/", "select * from t into outfile '/tmp/x'", ""])
    assert.equal(L.clasificar(q).lectura, false, q);
});

test("clasificar: UPDATE/DELETE without WHERE is detected, with WHERE is not; WHERE inside a string or comment does not count", () => {
  assert.equal(L.clasificar("UPDATE t SET a=1").sentencias[0].sinWhere, true);
  assert.equal(L.clasificar("delete from t").sentencias[0].sinWhere, true);
  assert.equal(L.clasificar("UPDATE t SET a=1 where id=1").sentencias[0].sinWhere, false);
  assert.equal(L.clasificar("UPDATE t SET a='where'").sentencias[0].sinWhere, true);
  assert.equal(L.clasificar("DELETE FROM t -- where id=1").sentencias[0].sinWhere, true);
  assert.equal(L.clasificar("select * from t").sentencias[0].sinWhere, false);
});

test("clasificar: several statements; if any is not a read, the whole is not a read", () => {
  assert.equal(L.clasificar("select 1; select 2;").lectura, true);
  const c = L.clasificar("select 1; delete from t; select 3");
  assert.equal(c.lectura, false);
  assert.equal(c.sentencias.length, 3);
  assert.equal(c.sentencias[1].sinWhere, true);
  assert.equal(L.clasificar("select ';' ; select 2").sentencias.length, 2);
  assert.equal(L.clasificar("select 'a;b'").sentencias.length, 1);
});

test("parseSalida: header, NULL, escapes and 200-row cap", () => {
  const r = L.parseSalida("id\tn\n1\tNULL\n2\ta\\tb\\nc\n");
  assert.deepEqual(r.cols, ["id", "n"]);
  assert.deepEqual(r.filas, [["1", null], ["2", "a\tb\nc"]]);
  const big = "x\n" + Array.from({ length: 500 }, (_, i) => i).join("\n");
  const g = L.parseSalida(big);
  assert.equal(g.filas.length, 200);
  assert.equal(g.total, 500);
  assert.deepEqual(L.parseSalida(""), { cols: [], filas: [], total: 0 });
});

test("tables: parsing, filter and SELECT with LIMIT 50", () => {
  const ts = L.parseTablas("Tables_in_db\nusers\norders\n");
  assert.deepEqual(ts, ["users", "orders"]);
  assert.deepEqual(L.filtrarTablas(ts, "ORD"), ["orders"]);
  assert.equal(L.selectTabla("users"), "SELECT * FROM `users` LIMIT 50");
  assert.equal(L.selectTabla("a`b"), "SELECT * FROM `a``b` LIMIT 50");
});

test("parseNombres: sections without duplicates", () => {
  assert.deepEqual(L.parseNombres("QA\nPRO SLAVE\n\nQA\n"), ["QA", "PRO SLAVE"]);
});

test("the password never appears in argv: mysql only sees it through MYSQL_PWD (fake file and mysql)", () => {
  const dir = mkdtempSync(join(tmpdir(), "dbx-"));
  const CLAVE = "fake-password-9f3a";
  const fichero = join(dir, "conexiones");
  writeFileSync(fichero, `##### OTHER #####\nDBHOST=h2\nDBUSERNAME=u2\nDBPASSWORD=nope\nDBNAME=d2\n\n##### QA #####\nDBHOST=host-qa\nDBUSERNAME=usr\nDBPASSWORD=${CLAVE}\nDBNAME=bd\n`);
  const falso = join(dir, "mysql");
  writeFileSync(falso, '#!/bin/sh\necho "pwd=$MYSQL_PWD"\necho "args=$*"\n');
  chmodSync(falso, 0o755);

  const [cmd, args] = L.argvMysql("QA", "SELECT 1", { fichero, mysql: falso });
  assert.ok(!JSON.stringify([cmd, args]).includes(CLAVE));
  const out = execFileSync(cmd, args, { encoding: "utf8" });
  assert.match(out, new RegExp(`pwd=${CLAVE}`));          // arrives through the environment
  const argsMysql = out.split("args=")[1];
  assert.ok(!argsMysql.includes(CLAVE));                   // not through mysql argv
  assert.match(argsMysql, /-h host-qa -u usr bd -e SELECT 1/);

  const [c2, a2] = L.argvConexiones({ fichero });
  assert.ok(!JSON.stringify([c2, a2]).includes(CLAVE));
  const nombres = L.parseNombres(execFileSync(c2, a2, { encoding: "utf8" }));
  assert.deepEqual(nombres, ["OTHER", "QA"]);
  assert.ok(!nombres.join().includes(CLAVE));
});

// --- Editing connections: always on a temporary file, never ~/conexionesLocal ---
const tmpFichero = (txt) => {
  const f = join(mkdtempSync(join(tmpdir(), "dbx-")), "conexiones");
  writeFileSync(f, txt);
  return f;
};
const correr = ([c, a]) => execFileSync(c, a, { encoding: "utf8" });
const leerF = (f) => readFileSync(f, "utf8");
const BASE = "##### UNO #####\nDBHOST=h1\nDBUSERNAME=u1\nDBPASSWORD=p1\nDBNAME=d1\n\n##### DOS #####\nDBHOST=h2\nDBUSERNAME=u2\nDBPASSWORD=p2\nDBNAME=d2\n";

test("guardar: an existing section is rewritten, the rest untouched, with .bak and 600", () => {
  const f = tmpFichero(BASE);
  correr(L.argvGuardar({ nombre: "UNO", host: "nuevo", usuario: "uu", clave: "", bbdd: "dd" }, { fichero: f }));
  assert.equal(leerF(f), BASE.replace("DBHOST=h1", "DBHOST=nuevo").replace("DBUSERNAME=u1", "DBUSERNAME=uu").replace("DBNAME=d1", "DBNAME=dd"));
  assert.equal(leerF(f + ".bak"), BASE);
  assert.equal(statSync(f).mode & 0o777, 0o600);
});

test("guardar: a new password replaces; an empty one keeps the old one", () => {
  const f = tmpFichero(BASE);
  correr(L.argvGuardar({ nombre: "DOS", host: "h2", usuario: "u2", clave: "nueva", bbdd: "d2" }, { fichero: f }));
  assert.match(leerF(f), /##### DOS #####\nDBHOST=h2\nDBUSERNAME=u2\nDBPASSWORD=nueva\nDBNAME=d2\n/);
  correr(L.argvGuardar({ nombre: "DOS", host: "h3", usuario: "u2", clave: "", bbdd: "d2" }, { fichero: f }));
  assert.match(leerF(f), /DBHOST=h3\nDBUSERNAME=u2\nDBPASSWORD=nueva\n/);
});

test("guardar: a new section is appended at the end", () => {
  const f = tmpFichero(BASE);
  correr(L.argvGuardar({ nombre: "PRO WRITE", host: "hp", usuario: "up", clave: "cp", bbdd: "dp" }, { fichero: f }));
  assert.equal(leerF(f), BASE + "\n##### PRO WRITE #####\nDBHOST=hp\nDBUSERNAME=up\nDBPASSWORD=cp\nDBNAME=dp\n");
});

test("guardar: a missing file is created; values with quotes, $ and spaces survive eval", () => {
  const f = join(mkdtempSync(join(tmpdir(), "dbx-")), "nuevo");
  const clave = `a'b "c" $HOME \\n \`x\``;
  correr(L.argvGuardar({ nombre: "X", host: "h", usuario: "u", clave, bbdd: "d" }, { fichero: f }));
  const sal = execFileSync("sh", ["-c", 'eval "$(awk \'$0=="##### X #####"{f=1;next} /^$/{f=0} f\' "$1")"; printf %s "$DBPASSWORD"', "sh", f], { encoding: "utf8" });
  assert.equal(sal, clave);
});

test("borrar: removes the whole section and keeps the rest", () => {
  const f = tmpFichero(BASE);
  correr(L.argvBorrar("UNO", { fichero: f }));
  assert.equal(leerF(f), "##### DOS #####\nDBHOST=h2\nDBUSERNAME=u2\nDBPASSWORD=p2\nDBNAME=d2\n");
  assert.equal(leerF(f + ".bak"), BASE);
  const g = tmpFichero(BASE);
  correr(L.argvBorrar("DOS", { fichero: g }));
  assert.equal(leerF(g), "##### UNO #####\nDBHOST=h1\nDBUSERNAME=u1\nDBPASSWORD=p1\nDBNAME=d1\n\n");
});

test("guardar: a name with shell/awk metacharacters is not interpreted", () => {
  const f = tmpFichero(BASE);
  correr(L.argvGuardar({ nombre: "a$(touch /tmp/dbx-pwn)\"b", host: "h", usuario: "u", clave: "c", bbdd: "d" }, { fichero: f }));
  assert.match(leerF(f), /##### a\$\(touch \/tmp\/dbx-pwn\)"b #####/);
});

test("validar: rejects empty values, line breaks and #####", () => {
  const ok = { nombre: "N", host: "h", usuario: "u", clave: "", bbdd: "d" };
  assert.equal(L.validar(ok), null);
  for (const k of ["nombre", "host", "usuario", "bbdd"]) {
    assert.ok(L.validar({ ...ok, [k]: "" }), k);
    assert.ok(L.validar({ ...ok, [k]: "a\nb" }), k);
    assert.ok(L.validar({ ...ok, [k]: "a ##### b" }), k);
  }
  assert.ok(L.validar({ ...ok, clave: "a\nb" }));
});

test("argvProbar: the password goes in a positional argument, not in the script", () => {
  const [, a] = L.argvProbar({ host: "h", usuario: "u", clave: "secret", bbdd: "d" });
  assert.ok(!a[1].includes("secret"));
  assert.equal(a[5], "secret");
});

test("argvDetalle: returns host/user/database and never the password", () => {
  const f = tmpFichero(BASE);
  const sal = correr(L.argvDetalle("DOS", { fichero: f }));
  assert.deepEqual(L.parseDetalle(sal), { host: "h2", usuario: "u2", bbdd: "d2" });
  assert.ok(!sal.includes("p2"));
});
