import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { FIN, INICIO, aplicar, cambiosEntre, catalogo, detectar, leerLock, modificados } from "../lib/paquetes.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
function escribir(base, ficheros) {
  for (const [rel, txt] of Object.entries(ficheros)) {
    fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true });
    fs.writeFileSync(path.join(base, rel), typeof txt === "string" ? txt : JSON.stringify(txt));
  }
}

/** Toy library with three packs. */
function libreria(ver = "1.0.0") {
  const lib = tmp();
  escribir(lib, {
    VERSION: ver + "\n",
    "CHANGELOG.md": "# Changes\n\n## 1.1.0\n\n- New react.\n\n## 1.0.0\n\n- First.\n",
    "templates/CLAUDE.proyecto.md": "# CLAUDE.md\n\nTemplate.\n",
    "packs/react/pack.json": { nombre: "react", descripcion: "React", detecta: [{ npm: "react" }], requiere: [] },
    "packs/react/claude.md": "- React rule.",
    "packs/react/skills/react/SKILL.md": "react v1",
    "packs/nextjs/pack.json": { nombre: "nextjs", descripcion: "Next", detecta: [{ npm: "next" }], requiere: ["react"] },
    "packs/nextjs/claude.md": "- Next rule.",
    "packs/nextjs/skills/nextjs/SKILL.md": "next v1",
    "packs/java/pack.json": { nombre: "java", descripcion: "Java", detecta: [{ fichero: "pom.xml", contiene: "spring-boot" }], requiere: [] },
    "packs/java/agents/java-experto.md": "java",
  });
  return lib;
}

test("detects by npm dependency and adds the requirements", () => {
  const lib = libreria();
  const p = tmp();
  escribir(p, { "package.json": { dependencies: { next: "16" } } });
  assert.deepEqual(detectar(p, catalogo(lib)), ["nextjs", "react"]);
});

test("detects by file and content", () => {
  const lib = libreria();
  const p = tmp();
  escribir(p, { "pom.xml": "<artifactId>spring-boot-starter</artifactId>" });
  assert.deepEqual(detectar(p, catalogo(lib)), ["java"]);
  const q = tmp();
  escribir(q, { "pom.xml": "<artifactId>other</artifactId>" });
  assert.deepEqual(detectar(q, catalogo(lib)), []);
});

test("init installs files, lock and block into a new CLAUDE.md", () => {
  const lib = libreria();
  const p = tmp();
  const r = aplicar(p, lib, ["nextjs"]);
  assert.deepEqual(r.paquetes, ["nextjs", "react"]);
  assert.equal(fs.readFileSync(path.join(p, ".claude/skills/react/SKILL.md"), "utf8"), "react v1");
  const md = fs.readFileSync(path.join(p, "CLAUDE.md"), "utf8");
  assert.match(md, /Template\./);
  assert.match(md, /### nextjs\n\n- Next rule\./);
  assert.equal(leerLock(p).version, "1.0.0");
});

test("keeps what is outside the block and does not duplicate it when reapplied", () => {
  const lib = libreria();
  const p = tmp();
  escribir(p, { "CLAUDE.md": "# Mine\n\nBefore.\n" });
  aplicar(p, lib, ["react"]);
  fs.appendFileSync(path.join(p, "CLAUDE.md"), "\nAfter.\n");
  aplicar(p, lib, ["react"]);
  const md = fs.readFileSync(path.join(p, "CLAUDE.md"), "utf8");
  assert.equal(md.split(INICIO).length, 2);
  assert.match(md, /Before\./);
  assert.match(md, /After\./);
  assert.ok(md.trimEnd().endsWith(FIN));
});

test("update: updates untouched files and leaves .nuevo next to modified ones", () => {
  const lib = libreria();
  const p = tmp();
  aplicar(p, lib, ["nextjs"]);
  fs.writeFileSync(path.join(p, ".claude/skills/react/SKILL.md"), "react my way");
  assert.deepEqual(modificados(p), [".claude/skills/react/SKILL.md"]);
  escribir(lib, { VERSION: "1.1.0", "packs/react/skills/react/SKILL.md": "react v2", "packs/nextjs/skills/nextjs/SKILL.md": "next v2" });
  const r = aplicar(p, lib, leerLock(p).paquetes);
  assert.deepEqual(r.escritos, [".claude/skills/nextjs/SKILL.md"]);
  assert.deepEqual(r.conflictos, [".claude/skills/react/SKILL.md"]);
  assert.equal(fs.readFileSync(path.join(p, ".claude/skills/react/SKILL.md"), "utf8"), "react my way");
  assert.equal(fs.readFileSync(path.join(p, ".claude/skills/react/SKILL.md.nuevo"), "utf8"), "react v2");
  assert.equal(leerLock(p).version, "1.1.0");
});

test("does not overwrite a file that existed before installing", () => {
  const lib = libreria();
  const p = tmp();
  escribir(p, { ".claude/skills/react/SKILL.md": "mine" });
  const r = aplicar(p, lib, ["react"]);
  assert.deepEqual(r.conflictos, [".claude/skills/react/SKILL.md"]);
  assert.equal(fs.readFileSync(path.join(p, ".claude/skills/react/SKILL.md"), "utf8"), "mine");
});

test("remove deletes untouched files, keeps modified ones and cleans up empty folders", () => {
  const lib = libreria();
  const p = tmp();
  aplicar(p, lib, ["nextjs", "java"]);
  fs.writeFileSync(path.join(p, ".claude/agents/java-experto.md"), "edited");
  const r = aplicar(p, lib, ["react"]);
  assert.deepEqual(r.borrados, [".claude/skills/nextjs/SKILL.md"]);
  assert.deepEqual(r.conservados, [".claude/agents/java-experto.md"]);
  assert.ok(!fs.existsSync(path.join(p, ".claude/skills/nextjs")));
  assert.doesNotMatch(fs.readFileSync(path.join(p, "CLAUDE.md"), "utf8"), /### nextjs/);
});

test("replaces a block written with the old Spanish start marker instead of duplicating it", () => {
  const p = tmp();
  const old = "<!-- claude-config:inicio · no edites este bloque: lo gestiona claude-config -->";
  escribir(p, { "CLAUDE.md": `# Mine\n\n${old}\n\nOld rules.\n\n${FIN}\n` });
  aplicar(p, libreria(), ["react"]);
  const md = fs.readFileSync(path.join(p, "CLAUDE.md"), "utf8");
  assert.equal(md.split("<!-- claude-config:inicio").length, 2);
  assert.ok(md.includes(INICIO));
  assert.doesNotMatch(md, /Old rules\./);
});

test("removing every pack deletes the block from CLAUDE.md", () => {
  const lib = libreria();
  const p = tmp();
  aplicar(p, lib, ["react"]);
  aplicar(p, lib, []);
  assert.ok(!fs.readFileSync(path.join(p, "CLAUDE.md"), "utf8").includes(INICIO));
});

test("adds .claude/ to .prettierignore only once, and only if it exists", () => {
  const lib = libreria();
  const p = tmp();
  escribir(p, { ".prettierignore": "dist/" });
  aplicar(p, lib, ["react"]);
  aplicar(p, lib, ["react"]);
  assert.equal(fs.readFileSync(path.join(p, ".prettierignore"), "utf8"), "dist/\n.claude/\n");
  const q = tmp();
  aplicar(q, lib, ["react"]);
  assert.ok(!fs.existsSync(path.join(q, ".prettierignore")));
});

test("adds .claude/ to ignorePatterns in .oxfmtrc.json only once, and only if it exists", () => {
  const lib = libreria();
  const p = tmp();
  escribir(p, { ".oxfmtrc.json": JSON.stringify({ printWidth: 100, ignorePatterns: ["dist"] }) });
  assert.ok(aplicar(p, lib, ["react"]).escritos.includes(".oxfmtrc.json (+ .claude/)"));
  assert.ok(!aplicar(p, lib, ["react"]).escritos.includes(".oxfmtrc.json (+ .claude/)"));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(p, ".oxfmtrc.json"), "utf8")), {
    printWidth: 100,
    ignorePatterns: ["dist", ".claude/"]
  });
  const q = tmp();
  escribir(q, { ".oxfmtrc.json": "{ // with comments\n}" });
  aplicar(q, lib, ["react"]);
  assert.equal(fs.readFileSync(path.join(q, ".oxfmtrc.json"), "utf8"), "{ // with comments\n}");
  assert.ok(!fs.existsSync(path.join(tmp(), ".oxfmtrc.json")));
});

test(".oxfmtrc.json: creates ignorePatterns if missing and keeps the indentation", () => {
  const lib = libreria();
  const p = tmp();
  escribir(p, { ".oxfmtrc.json": '{\n\t"printWidth": 100\n}\n' });
  aplicar(p, lib, ["react"]);
  assert.equal(fs.readFileSync(path.join(p, ".oxfmtrc.json"), "utf8"), '{\n\t"printWidth": 100,\n\t"ignorePatterns": [\n\t\t".claude/"\n\t]\n}\n');
});

test(".oxfmtrc.json: leaves it alone if it already ignores .claude/** or is not an object", () => {
  const lib = libreria();
  for (const contenido of ['{ "ignorePatterns": [".claude/**"] }', "null", "[]", '{ "ignorePatterns": "dist" }']) {
    const p = tmp();
    escribir(p, { ".oxfmtrc.json": contenido });
    assert.doesNotThrow(() => aplicar(p, lib, ["react"]));
    assert.equal(fs.readFileSync(path.join(p, ".oxfmtrc.json"), "utf8"), contenido);
  }
});

test("the block has blank lines next to the comments (prettier format)", () => {
  const p = tmp();
  aplicar(p, libreria(), ["react"]);
  const md = fs.readFileSync(path.join(p, "CLAUDE.md"), "utf8");
  assert.ok(md.includes(INICIO + "\n\n## "));
  assert.ok(md.includes("\n\n" + FIN));
});

test("fails with unknown packs", () => {
  assert.throws(() => aplicar(tmp(), libreria(), ["cobol"]), /cobol/);
});

test("changelog between versions", () => {
  const lib = libreria("1.1.0");
  assert.match(cambiosEntre(lib, "1.0.0", "1.1.0"), /New react/);
  assert.doesNotMatch(cambiosEntre(lib, "1.0.0", "1.1.0"), /First/);
});
