import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { library } from "../lib/packs.mjs";
import { keyName } from "../lib/terminal.mjs";
import { changes, createState, hasPending, draw, handleKey } from "../lib/tui.mjs";

const pack = (id, requires = []) => ({ id, descripcion: `Rules for ${id}`, requiere: requires });
const cat = { java: pack("java"), nextjs: pack("nextjs", ["react"]), react: pack("react"), zod: pack("zod") };
const data = (extra = {}) => ({
  project: "/p", version: "1.2.0", cat, lock: null, detected: ["react"], modified: [],
  library: [{ type: "Commands", name: "/audit", text: "Audits the project" }], news: ["## 1.2.0", "- New thing"], ...extra,
});
const withLock = (packList, version = "1.2.0") => data({ lock: { version, paquetes: packList } });
/** Presses several keys; returns the state and the last action. */
const press = (e, ...keyList) => keyList.reduce(([x], t) => handleKey(x, t), [e, null]);
const text = (e, cols = 100, rows = 20) => draw(e, cols, rows).map((l) => l.map(([t]) => t).join("")).join("\n");

test("new project: detected packs start checked and enter asks for confirmation before installing", () => {
  const [e, a] = press(createState(data()), "enter");
  assert.equal(a, null);
  assert.match(text(e), /Install claude-config/);
  assert.deepEqual(press(e, "enter")[1], { type: "install", ids: ["react"] });
  assert.equal(press(e, "esc")[0].confirm, false);
});

test("checking a pack pulls in its requirements and they cannot be removed", () => {
  const [e] = press(createState(withLock([])), "down", "space");
  assert.deepEqual(changes(e), { added: ["nextjs", "react"], removed: [] });
  assert.match(text(e), /required by nextjs/);
  const [f] = press(e, "down", "space");
  assert.deepEqual(changes(f).added, ["nextjs", "react"]);
});

test("unchecking an installed pack leaves it pending removal", () => {
  const [e] = press(createState(withLock(["react", "zod"])), "down", "down", "down", "space");
  assert.deepEqual(changes(e), { added: [], removed: ["zod"] });
  assert.match(text(e), /1 unapplied change/);
});

test("up to date there is nothing to apply; with an outdated version there is", () => {
  assert.equal(hasPending(createState(withLock(["react"]))), false);
  assert.equal(press(createState(withLock(["react"])), "enter")[0].confirm, false);
  const [e] = press(createState(withLock(["react"], "1.0.0")), "enter");
  assert.match(text(e), /from v1\.0\.0 to v1\.2\.0/);
});

test("tabs: tab wraps around, numbers jump and the cursor returns to the top", () => {
  const e = createState(data());
  assert.equal(press(e, "tab", "tab", "tab", "tab")[0].tab, 0);
  assert.equal(press(e, "shift+tab")[0].tab, 3);
  assert.equal(press(e, "down", "3")[0].cursor, 0);
  assert.match(text(press(e, "2")[0]), /doesn't use claude-config yet/);
  assert.match(text(press(e, "3")[0]), /\/audit/);
  assert.match(text(press(e, "4")[0]), /v1\.2\.0[\s\S]*New thing/);
});

test("the cursor stays inside the list", () => {
  const e = createState(data());
  assert.equal(press(e, "up")[0].cursor, 0);
  assert.equal(press(e, "pagedown", "pagedown")[0].cursor, 3);
});

test("the screen fills the exact rows, never exceeds the width and always shows the cursor", () => {
  const many = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`p${String(i).padStart(2, "0")}`, pack(`p${i}`)]));
  for (const [cols, rows] of [[40, 10], [80, 24], [200, 50]]) {
    let e = createState(data({ cat: many, detected: [] }));
    for (let i = 0; i < 40; i++) {
      const lines = draw(e, cols, rows);
      assert.equal(lines.length, rows);
      for (const l of lines) assert.ok(l.reduce((n, [t]) => n + [...t].length, 0) <= cols);
      assert.match(text(e, cols, rows), /›/);
      [e] = handleKey(e, "down");
    }
  }
});

test("quit and update", () => {
  const e = createState(data());
  assert.equal(handleKey(e, "q")[1].type, "quit");
  assert.equal(handleKey(e, "ctrl+c")[1].type, "quit");
  assert.equal(handleKey(e, "u")[1].type, "update");
});

test("Node key names", () => {
  assert.equal(keyName("\r", { name: "return" }), "enter");
  assert.equal(keyName("\t", { name: "tab", shift: true }), "shift+tab");
  assert.equal(keyName(" ", { name: "space" }), "space");
  assert.equal(keyName("\x03", { name: "c", ctrl: true }), "ctrl+c");
  assert.equal(keyName("1", { name: "1" }), "1");
});

test("purposes.json explains every skill and agent in the repo, and none that no longer exists", () => {
  const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const purposes = JSON.parse(fs.readFileSync(path.join(repo, "lib", "purposes.json"), "utf8"));
  assert.deepEqual(library(repo).map((b) => b.name).sort(), Object.keys(purposes).sort());
});

test("library and what's new: on a narrow terminal the end is reachable and ↑ responds on the first press", () => {
  const longOnes = Array.from({ length: 10 }, (_, i) => ({ type: "Commands", name: `/c${i}`, text: "word ".repeat(20) + `end${i}` }));
  const size = { cols: 50, rows: 12 };
  let e = handleKey(createState(data({ library: longOnes })), "3", size)[0];
  for (let i = 0; i < 200; i++) [e] = handleKey(e, "down", size);
  const below = text(e, size.cols, size.rows);
  assert.match(below, /end9/);
  assert.notEqual(text(handleKey(e, "up", size)[0], size.cols, size.rows), below);
});

test("updating with unapplied changes asks for confirmation", () => {
  const [e, a] = press(createState(withLock(["react"])), "space", "u");
  assert.equal(a, null);
  assert.match(text(e), /without applying the changes/);
  assert.equal(press(e, "enter")[1].type, "update");
  assert.equal(press(e, "esc")[0].confirm, false);
});

test("the report shows warnings even if it does not fit", () => {
  const result = ["✓ claude-config", ...Array.from({ length: 20 }, (_, i) => `  + f${i}`), "  ⚠ you changed a.md: the new version is in a.md.nuevo"];
  const screenText = text({ ...createState(data()), result }, 80, 12);
  assert.match(screenText, /a\.md\.nuevo/);
  assert.match(screenText, /and \d+ more lines/);
  assert.match(screenText, /Press any key/);
});
