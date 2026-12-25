import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { biblioteca } from "../lib/paquetes.mjs";
import { nombreTecla } from "../lib/terminal.mjs";
import { cambios, crearEstado, pendiente, pintar, tecla } from "../lib/tui.mjs";

const paquete = (id, requiere = []) => ({ id, descripcion: `Rules for ${id}`, requiere });
const cat = { java: paquete("java"), nextjs: paquete("nextjs", ["react"]), react: paquete("react"), zod: paquete("zod") };
const datos = (extra = {}) => ({
  proyecto: "/p", version: "1.2.0", cat, lock: null, detectados: ["react"], modificados: [],
  biblioteca: [{ tipo: "Commands", nombre: "/auditar", texto: "Audits the project" }], novedades: ["## 1.2.0", "- New thing"], ...extra,
});
const conLock = (paquetes, version = "1.2.0") => datos({ lock: { version, paquetes } });
/** Presses several keys; returns the state and the last action. */
const pulsar = (e, ...teclas) => teclas.reduce(([x], t) => tecla(x, t), [e, null]);
const texto = (e, cols = 100, filas = 20) => pintar(e, cols, filas).map((l) => l.map(([t]) => t).join("")).join("\n");

test("new project: detected packs start checked and enter asks for confirmation before installing", () => {
  const [e, a] = pulsar(crearEstado(datos()), "enter");
  assert.equal(a, null);
  assert.match(texto(e), /Install claude-config/);
  assert.deepEqual(pulsar(e, "enter")[1], { tipo: "instalar", ids: ["react"] });
  assert.equal(pulsar(e, "esc")[0].confirmar, false);
});

test("checking a pack pulls in its requirements and they cannot be removed", () => {
  const [e] = pulsar(crearEstado(conLock([])), "down", "space");
  assert.deepEqual(cambios(e), { nuevos: ["nextjs", "react"], fuera: [] });
  assert.match(texto(e), /required by nextjs/);
  const [f] = pulsar(e, "down", "space");
  assert.deepEqual(cambios(f).nuevos, ["nextjs", "react"]);
});

test("unchecking an installed pack leaves it pending removal", () => {
  const [e] = pulsar(crearEstado(conLock(["react", "zod"])), "down", "down", "down", "space");
  assert.deepEqual(cambios(e), { nuevos: [], fuera: ["zod"] });
  assert.match(texto(e), /1 unapplied change/);
});

test("up to date there is nothing to apply; with an outdated version there is", () => {
  assert.equal(pendiente(crearEstado(conLock(["react"]))), false);
  assert.equal(pulsar(crearEstado(conLock(["react"])), "enter")[0].confirmar, false);
  const [e] = pulsar(crearEstado(conLock(["react"], "1.0.0")), "enter");
  assert.match(texto(e), /from v1\.0\.0 to v1\.2\.0/);
});

test("tabs: tab wraps around, numbers jump and the cursor returns to the top", () => {
  const e = crearEstado(datos());
  assert.equal(pulsar(e, "tab", "tab", "tab", "tab")[0].pestana, 0);
  assert.equal(pulsar(e, "shift+tab")[0].pestana, 3);
  assert.equal(pulsar(e, "down", "3")[0].cursor, 0);
  assert.match(texto(pulsar(e, "2")[0]), /doesn't use claude-config yet/);
  assert.match(texto(pulsar(e, "3")[0]), /\/auditar/);
  assert.match(texto(pulsar(e, "4")[0]), /v1\.2\.0[\s\S]*New thing/);
});

test("the cursor stays inside the list", () => {
  const e = crearEstado(datos());
  assert.equal(pulsar(e, "up")[0].cursor, 0);
  assert.equal(pulsar(e, "pagedown", "pagedown")[0].cursor, 3);
});

test("the screen fills the exact rows, never exceeds the width and always shows the cursor", () => {
  const muchos = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`p${String(i).padStart(2, "0")}`, paquete(`p${i}`)]));
  for (const [cols, filas] of [[40, 10], [80, 24], [200, 50]]) {
    let e = crearEstado(datos({ cat: muchos, detectados: [] }));
    for (let i = 0; i < 40; i++) {
      const lineas = pintar(e, cols, filas);
      assert.equal(lineas.length, filas);
      for (const l of lineas) assert.ok(l.reduce((n, [t]) => n + [...t].length, 0) <= cols);
      assert.match(texto(e, cols, filas), /›/);
      [e] = tecla(e, "down");
    }
  }
});

test("quit and update", () => {
  const e = crearEstado(datos());
  assert.equal(tecla(e, "q")[1].tipo, "salir");
  assert.equal(tecla(e, "ctrl+c")[1].tipo, "salir");
  assert.equal(tecla(e, "u")[1].tipo, "actualizar");
});

test("Node key names", () => {
  assert.equal(nombreTecla("\r", { name: "return" }), "enter");
  assert.equal(nombreTecla("\t", { name: "tab", shift: true }), "shift+tab");
  assert.equal(nombreTecla(" ", { name: "space" }), "space");
  assert.equal(nombreTecla("\x03", { name: "c", ctrl: true }), "ctrl+c");
  assert.equal(nombreTecla("1", { name: "1" }), "1");
});

test("para-que.json explains every skill and agent in the repo, and none that no longer exists", () => {
  const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const paraQue = JSON.parse(fs.readFileSync(path.join(repo, "lib", "para-que.json"), "utf8"));
  assert.deepEqual(biblioteca(repo).map((b) => b.nombre).sort(), Object.keys(paraQue).sort());
});

test("library and what's new: on a narrow terminal the end is reachable and ↑ responds on the first press", () => {
  const largas = Array.from({ length: 10 }, (_, i) => ({ tipo: "Commands", nombre: `/c${i}`, texto: "word ".repeat(20) + `end${i}` }));
  const tam = { cols: 50, filas: 12 };
  let e = tecla(crearEstado(datos({ biblioteca: largas })), "3", tam)[0];
  for (let i = 0; i < 200; i++) [e] = tecla(e, "down", tam);
  const abajo = texto(e, tam.cols, tam.filas);
  assert.match(abajo, /end9/);
  assert.notEqual(texto(tecla(e, "up", tam)[0], tam.cols, tam.filas), abajo);
});

test("updating with unapplied changes asks for confirmation", () => {
  const [e, a] = pulsar(crearEstado(conLock(["react"])), "space", "u");
  assert.equal(a, null);
  assert.match(texto(e), /without applying the changes/);
  assert.equal(pulsar(e, "enter")[1].tipo, "actualizar");
  assert.equal(pulsar(e, "esc")[0].confirmar, false);
});

test("the report shows warnings even if it does not fit", () => {
  const resultado = ["✓ claude-config", ...Array.from({ length: 20 }, (_, i) => `  + f${i}`), "  ⚠ you changed a.md: the new version is in a.md.nuevo"];
  const pantalla = texto({ ...crearEstado(datos()), resultado }, 80, 12);
  assert.match(pantalla, /a\.md\.nuevo/);
  assert.match(pantalla, /and \d+ more lines/);
  assert.match(pantalla, /Press any key/);
});
