import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { END, START, apply, changesBetween, catalog, detect, readLock, modified } from "../lib/packs.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "cc-"));
function write(base, files) {
  for (const [rel, txt] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true });
    fs.writeFileSync(path.join(base, rel), typeof txt === "string" ? txt : JSON.stringify(txt));
  }
}

/** Toy library with three packs. */
function libDir(ver = "1.0.0") {
  const lib = tmp();
  write(lib, {
    VERSION: ver + "\n",
    "CHANGELOG.md": "# Changes\n\n## 1.1.0\n\n- New react.\n\n## 1.0.0\n\n- First.\n",
    "templates/CLAUDE.project.md": "# CLAUDE.md\n\nTemplate.\n",
    "packs/react/pack.json": { name: "react", descripcion: "React", detecta: [{ npm: "react" }], requiere: [] },
    "packs/react/claude.md": "- React rule.",
    "packs/react/skills/react/SKILL.md": "react v1",
    "packs/nextjs/pack.json": { name: "nextjs", descripcion: "Next", detecta: [{ npm: "next" }], requiere: ["react"] },
    "packs/nextjs/claude.md": "- Next rule.",
    "packs/nextjs/skills/nextjs/SKILL.md": "next v1",
    "packs/java/pack.json": { name: "java", descripcion: "Java", detecta: [{ fichero: "pom.xml", contiene: "spring-boot" }], requiere: [] },
    "packs/java/agents/java-expert.md": "java",
  });
  return lib;
}

test("detects by npm dependency and adds the requirements", () => {
  const lib = libDir();
  const p = tmp();
  write(p, { "package.json": { dependencies: { next: "16" } } });
  assert.deepEqual(detect(p, catalog(lib)), ["nextjs", "react"]);
});

test("detects by file and content", () => {
  const lib = libDir();
  const p = tmp();
  write(p, { "pom.xml": "<artifactId>spring-boot-starter</artifactId>" });
  assert.deepEqual(detect(p, catalog(lib)), ["java"]);
  const q = tmp();
  write(q, { "pom.xml": "<artifactId>other</artifactId>" });
  assert.deepEqual(detect(q, catalog(lib)), []);
});

test("init installs files, lock and block into a new CLAUDE.md", () => {
  const lib = libDir();
  const p = tmp();
  const r = apply(p, lib, ["nextjs"]);
  assert.deepEqual(r.paquetes, ["nextjs", "react"]);
  assert.equal(fs.readFileSync(path.join(p, ".claude/skills/react/SKILL.md"), "utf8"), "react v1");
  const md = fs.readFileSync(path.join(p, "CLAUDE.md"), "utf8");
  assert.match(md, /Template\./);
  assert.match(md, /### nextjs\n\n- Next rule\./);
  assert.equal(readLock(p).version, "1.0.0");
});

test("keeps what is outside the block and does not duplicate it when reapplied", () => {
  const lib = libDir();
  const p = tmp();
  write(p, { "CLAUDE.md": "# Mine\n\nBefore.\n" });
  apply(p, lib, ["react"]);
  fs.appendFileSync(path.join(p, "CLAUDE.md"), "\nAfter.\n");
  apply(p, lib, ["react"]);
  const md = fs.readFileSync(path.join(p, "CLAUDE.md"), "utf8");
  assert.equal(md.split(START).length, 2);
  assert.match(md, /Before\./);
  assert.match(md, /After\./);
  assert.ok(md.trimEnd().endsWith(END));
});

test("update: updates untouched files and leaves .nuevo next to modified ones", () => {
  const lib = libDir();
  const p = tmp();
  apply(p, lib, ["nextjs"]);
  fs.writeFileSync(path.join(p, ".claude/skills/react/SKILL.md"), "react my way");
  assert.deepEqual(modified(p), [".claude/skills/react/SKILL.md"]);
  write(lib, { VERSION: "1.1.0", "packs/react/skills/react/SKILL.md": "react v2", "packs/nextjs/skills/nextjs/SKILL.md": "next v2" });
  const r = apply(p, lib, readLock(p).paquetes);
  assert.deepEqual(r.written, [".claude/skills/nextjs/SKILL.md"]);
  assert.deepEqual(r.conflicts, [".claude/skills/react/SKILL.md"]);
  assert.equal(fs.readFileSync(path.join(p, ".claude/skills/react/SKILL.md"), "utf8"), "react my way");
  assert.equal(fs.readFileSync(path.join(p, ".claude/skills/react/SKILL.md.nuevo"), "utf8"), "react v2");
  assert.equal(readLock(p).version, "1.1.0");
});

test("does not overwrite a file that existed before installing", () => {
  const lib = libDir();
  const p = tmp();
  write(p, { ".claude/skills/react/SKILL.md": "mine" });
  const r = apply(p, lib, ["react"]);
  assert.deepEqual(r.conflicts, [".claude/skills/react/SKILL.md"]);
  assert.equal(fs.readFileSync(path.join(p, ".claude/skills/react/SKILL.md"), "utf8"), "mine");
});

test("remove deletes untouched files, keeps modified ones and cleans up empty folders", () => {
  const lib = libDir();
  const p = tmp();
  apply(p, lib, ["nextjs", "java"]);
  fs.writeFileSync(path.join(p, ".claude/agents/java-expert.md"), "edited");
  const r = apply(p, lib, ["react"]);
  assert.deepEqual(r.deleted, [".claude/skills/nextjs/SKILL.md"]);
  assert.deepEqual(r.kept, [".claude/agents/java-expert.md"]);
  assert.ok(!fs.existsSync(path.join(p, ".claude/skills/nextjs")));
  assert.doesNotMatch(fs.readFileSync(path.join(p, "CLAUDE.md"), "utf8"), /### nextjs/);
});

test("replaces a block written with the old Spanish start marker instead of duplicating it", () => {
  const p = tmp();
  const old = "<!-- claude-config:inicio · no edites este bloque: lo gestiona claude-config -->";
  write(p, { "CLAUDE.md": `# Mine\n\n${old}\n\nOld rules.\n\n${END}\n` });
  apply(p, libDir(), ["react"]);
  const md = fs.readFileSync(path.join(p, "CLAUDE.md"), "utf8");
  assert.equal(md.split("<!-- claude-config:inicio").length, 2);
  assert.ok(md.includes(START));
  assert.doesNotMatch(md, /Old rules\./);
});

test("removing every pack deletes the block from CLAUDE.md", () => {
  const lib = libDir();
  const p = tmp();
  apply(p, lib, ["react"]);
  apply(p, lib, []);
  assert.ok(!fs.readFileSync(path.join(p, "CLAUDE.md"), "utf8").includes(START));
});

test("adds .claude/ to .prettierignore only once, and only if it exists", () => {
  const lib = libDir();
  const p = tmp();
  write(p, { ".prettierignore": "dist/" });
  apply(p, lib, ["react"]);
  apply(p, lib, ["react"]);
  assert.equal(fs.readFileSync(path.join(p, ".prettierignore"), "utf8"), "dist/\n.claude/\n");
  const q = tmp();
  apply(q, lib, ["react"]);
  assert.ok(!fs.existsSync(path.join(q, ".prettierignore")));
});

test("adds .claude/ to ignorePatterns in .oxfmtrc.json only once, and only if it exists", () => {
  const lib = libDir();
  const p = tmp();
  write(p, { ".oxfmtrc.json": JSON.stringify({ printWidth: 100, ignorePatterns: ["dist"] }) });
  assert.ok(apply(p, lib, ["react"]).written.includes(".oxfmtrc.json (+ .claude/)"));
  assert.ok(!apply(p, lib, ["react"]).written.includes(".oxfmtrc.json (+ .claude/)"));
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(p, ".oxfmtrc.json"), "utf8")), {
    printWidth: 100,
    ignorePatterns: ["dist", ".claude/"]
  });
  const q = tmp();
  write(q, { ".oxfmtrc.json": "{ // with comments\n}" });
  apply(q, lib, ["react"]);
  assert.equal(fs.readFileSync(path.join(q, ".oxfmtrc.json"), "utf8"), "{ // with comments\n}");
  assert.ok(!fs.existsSync(path.join(tmp(), ".oxfmtrc.json")));
});

test(".oxfmtrc.json: creates ignorePatterns if missing and keeps the indentation", () => {
  const lib = libDir();
  const p = tmp();
  write(p, { ".oxfmtrc.json": '{\n\t"printWidth": 100\n}\n' });
  apply(p, lib, ["react"]);
  assert.equal(fs.readFileSync(path.join(p, ".oxfmtrc.json"), "utf8"), '{\n\t"printWidth": 100,\n\t"ignorePatterns": [\n\t\t".claude/"\n\t]\n}\n');
});

test(".oxfmtrc.json: leaves it alone if it already ignores .claude/** or is not an object", () => {
  const lib = libDir();
  for (const content of ['{ "ignorePatterns": [".claude/**"] }', "null", "[]", '{ "ignorePatterns": "dist" }']) {
    const p = tmp();
    write(p, { ".oxfmtrc.json": content });
    assert.doesNotThrow(() => apply(p, lib, ["react"]));
    assert.equal(fs.readFileSync(path.join(p, ".oxfmtrc.json"), "utf8"), content);
  }
});

test("the block has blank lines next to the comments (prettier format)", () => {
  const p = tmp();
  apply(p, libDir(), ["react"]);
  const md = fs.readFileSync(path.join(p, "CLAUDE.md"), "utf8");
  assert.ok(md.includes(START + "\n\n## "));
  assert.ok(md.includes("\n\n" + END));
});

test("fails with unknown packs", () => {
  assert.throws(() => apply(tmp(), libDir(), ["cobol"]), /cobol/);
});

test("changelog between versions", () => {
  const lib = libDir("1.1.0");
  assert.match(changesBetween(lib, "1.0.0", "1.1.0"), /New react/);
  assert.doesNotMatch(changesBetween(lib, "1.0.0", "1.1.0"), /First/);
});
