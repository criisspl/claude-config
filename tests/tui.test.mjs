import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { biblioteca } from "../lib/paquetes.mjs";
import { nombreTecla } from "../lib/terminal.mjs";
import { cambios, crearEstado, pendiente, pintar, tecla } from "../lib/tui.mjs";

const paquete = (id, requiere = []) => ({ id, descripcion: `Reglas de ${id}`, requiere });
const cat = { java: paquete("java"), nextjs: paquete("nextjs", ["react"]), react: paquete("react"), zod: paquete("zod") };
const datos = (extra = {}) => ({
  proyecto: "/p", version: "1.2.0", cat, lock: null, detectados: ["react"], modificados: [],
  biblioteca: [{ tipo: "Comandos", nombre: "/auditar", texto: "Audita el proyecto" }], novedades: ["## 1.2.0", "- Cosa nueva"], ...extra,
});
const conLock = (paquetes, version = "1.2.0") => datos({ lock: { version, paquetes } });
/** Pulsa varias teclas; devuelve el estado y la última acción. */
const pulsar = (e, ...teclas) => teclas.reduce(([x], t) => tecla(x, t), [e, null]);
const texto = (e, cols = 100, filas = 20) => pintar(e, cols, filas).map((l) => l.map(([t]) => t).join("")).join("\n");

test("proyecto nuevo: salen marcados los detectados y enter pide confirmación antes de instalar", () => {
  const [e, a] = pulsar(crearEstado(datos()), "enter");
  assert.equal(a, null);
  assert.match(texto(e), /¿Instalo claude-config/);
  assert.deepEqual(pulsar(e, "enter")[1], { tipo: "instalar", ids: ["react"] });
  assert.equal(pulsar(e, "esc")[0].confirmar, false);
});

test("marcar un paquete arrastra sus requisitos y no deja quitarlos", () => {
  const [e] = pulsar(crearEstado(conLock([])), "down", "space");
  assert.deepEqual(cambios(e), { nuevos: ["nextjs", "react"], fuera: [] });
  assert.match(texto(e), /lo pide nextjs/);
  const [f] = pulsar(e, "down", "space");
  assert.deepEqual(cambios(f).nuevos, ["nextjs", "react"]);
});

test("desmarcar uno instalado lo deja pendiente de quitar", () => {
  const [e] = pulsar(crearEstado(conLock(["react", "zod"])), "down", "down", "down", "space");
  assert.deepEqual(cambios(e), { nuevos: [], fuera: ["zod"] });
  assert.match(texto(e), /1 cambio sin aplicar/);
});

test("al día no hay nada que aplicar; con la versión atrasada, sí", () => {
  assert.equal(pendiente(crearEstado(conLock(["react"]))), false);
  assert.equal(pulsar(crearEstado(conLock(["react"])), "enter")[0].confirmar, false);
  const [e] = pulsar(crearEstado(conLock(["react"], "1.0.0")), "enter");
  assert.match(texto(e), /de la v1\.0\.0 a la v1\.2\.0/);
});

test("pestañas: tab da la vuelta, los números saltan y el cursor vuelve arriba", () => {
  const e = crearEstado(datos());
  assert.equal(pulsar(e, "tab", "tab", "tab", "tab")[0].pestana, 0);
  assert.equal(pulsar(e, "shift+tab")[0].pestana, 3);
  assert.equal(pulsar(e, "down", "3")[0].cursor, 0);
  assert.match(texto(pulsar(e, "2")[0]), /todavía no usa claude-config/);
  assert.match(texto(pulsar(e, "3")[0]), /\/auditar/);
  assert.match(texto(pulsar(e, "4")[0]), /v1\.2\.0[\s\S]*Cosa nueva/);
});

test("el cursor no se sale de la lista", () => {
  const e = crearEstado(datos());
  assert.equal(pulsar(e, "up")[0].cursor, 0);
  assert.equal(pulsar(e, "pagedown", "pagedown")[0].cursor, 3);
});

test("la pantalla ocupa las filas justas, no se pasa de ancho y enseña siempre el cursor", () => {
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

test("salir y actualizar", () => {
  const e = crearEstado(datos());
  assert.equal(tecla(e, "q")[1].tipo, "salir");
  assert.equal(tecla(e, "ctrl+c")[1].tipo, "salir");
  assert.equal(tecla(e, "u")[1].tipo, "actualizar");
});

test("nombres de tecla de Node", () => {
  assert.equal(nombreTecla("\r", { name: "return" }), "enter");
  assert.equal(nombreTecla("\t", { name: "tab", shift: true }), "shift+tab");
  assert.equal(nombreTecla(" ", { name: "space" }), "space");
  assert.equal(nombreTecla("\x03", { name: "c", ctrl: true }), "ctrl+c");
  assert.equal(nombreTecla("1", { name: "1" }), "1");
});

test("para-que.json explica cada skill y agente del repo, y ninguno que ya no exista", () => {
  const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const paraQue = JSON.parse(fs.readFileSync(path.join(repo, "lib", "para-que.json"), "utf8"));
  assert.deepEqual(biblioteca(repo).map((b) => b.nombre).sort(), Object.keys(paraQue).sort());
});

test("biblioteca y novedades: en una terminal estrecha se llega al final y ↑ responde a la primera", () => {
  const largas = Array.from({ length: 10 }, (_, i) => ({ tipo: "Comandos", nombre: `/c${i}`, texto: "palabra ".repeat(20) + `fin${i}` }));
  const tam = { cols: 50, filas: 12 };
  let e = tecla(crearEstado(datos({ biblioteca: largas })), "3", tam)[0];
  for (let i = 0; i < 200; i++) [e] = tecla(e, "down", tam);
  const abajo = texto(e, tam.cols, tam.filas);
  assert.match(abajo, /fin9/);
  assert.notEqual(texto(tecla(e, "up", tam)[0], tam.cols, tam.filas), abajo);
});

test("actualizar con cambios sin aplicar pide confirmación", () => {
  const [e, a] = pulsar(crearEstado(conLock(["react"])), "space", "u");
  assert.equal(a, null);
  assert.match(texto(e), /sin aplicar los cambios/);
  assert.equal(pulsar(e, "enter")[1].tipo, "actualizar");
  assert.equal(pulsar(e, "esc")[0].confirmar, false);
});

test("el informe enseña los avisos aunque no quepa entero", () => {
  const resultado = ["✓ claude-config", ...Array.from({ length: 20 }, (_, i) => `  + f${i}`), "  ⚠ a.md lo has cambiado: la versión nueva está en a.md.nuevo"];
  const pantalla = texto({ ...crearEstado(datos()), resultado }, 80, 12);
  assert.match(pantalla, /a\.md\.nuevo/);
  assert.match(pantalla, /y \d+ líneas más/);
  assert.match(pantalla, /Pulsa una tecla/);
});
