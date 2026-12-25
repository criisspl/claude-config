#!/usr/bin/env node
// Genera la página de presentación en web/dist/index.html: un solo fichero, sin dependencias ni CDNs.
// Los datos salen del repo (paquetes, agentes, comandos, versión) y las respuestas de la portada, de ejecutar los hooks.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { biblioteca, cambiosEntre, catalogo, detectar, ficherosDe, version } from "../lib/paquetes.mjs";

const WEB = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.join(WEB, "..");
const leer = (...p) => fs.readFileSync(path.join(...p), "utf8");
const escapar = (t) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const PRUEBAS = [
  { texto: "git push --force", hook: "git-safety", entrada: { command: "git push --force" }, bloquea: true },
  { texto: "git push origin main", hook: "git-safety", entrada: { command: "git push origin main" }, bloquea: true },
  { texto: "git reset --hard HEAD~3", hook: "git-safety", entrada: { command: "git reset --hard HEAD~3" }, bloquea: true },
  { texto: "leer package-lock.json", hook: "read-guard", entrada: { file_path: "/p/package-lock.json" }, bloquea: true },
  { texto: "git status", hook: "git-safety", entrada: { command: "git status" }, bloquea: false },
];

const EJEMPLOS = {
  "tienda-next": ["next", "react", "typescript", "tailwindcss", "zod", "@playwright/test"],
  "panel-react": ["react", "vite", "typescript", "vitest", "@supabase/supabase-js", "oxlint"],
  "app-svelte": ["svelte", "vite", "typescript", "vitest", "wrangler", "idb"],
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pagina-"));

function ejecutarHook({ texto, hook, entrada, bloquea }) {
  const r = spawnSync("bash", [path.join(LIB, "hooks", `${hook}.sh`)], {
    input: JSON.stringify({ tool_input: entrada, cwd: tmp }), cwd: tmp, encoding: "utf8", env: { ...process.env, HOME: tmp },
  });
  if ((r.status === 2) !== bloquea) throw new Error(`${hook} debería ${bloquea ? "bloquear" : "dejar pasar"} «${texto}» (salida ${r.status}: ${r.stderr})`);
  return { texto, hook, bloquea, mensaje: bloquea ? r.stderr.trim() : "" };
}

function ejemplo([nombre, deps]) {
  const dir = path.join(tmp, nombre);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ dependencies: Object.fromEntries(deps.map((d) => [d, "*"])) }));
  return { nombre, detectados: detectar(dir, cat) };
}

const cat = catalogo(LIB);
const ver = version(LIB);
const cosas = biblioteca(LIB);
const casos = ["comandos.tsv", "secretos.tsv"].flatMap((f) => leer(LIB, "tests", "redteam", f).split("\n")).filter((l) => l && !l.startsWith("#")).length;
const datos = {
  pruebas: PRUEBAS.map(ejecutarHook),
  ejemplos: Object.entries(EJEMPLOS).map(ejemplo),
  comun: {
    version: ver,
    cat: Object.fromEntries(Object.values(cat).map(({ id, descripcion, requiere }) => [id, { id, descripcion, requiere }])),
    ficheros: Object.fromEntries(Object.values(cat).map((p) => [p.id, Object.keys(ficherosDe(p))])),
    biblioteca: cosas.map(({ tipo, nombre, texto }) => ({ tipo, nombre, texto })),
    novedades: cambiosEntre(LIB, "", ver).split("\n").filter(Boolean).slice(0, 40),
  },
};
fs.rmSync(tmp, { recursive: true, force: true });

const modelos = ["opus", "sonnet", "haiku"].map((m) => {
  const agentes = cosas.filter((c) => c.tipo === "Agentes" && c.modelo === m);
  return `<div class="modelo"><h3>${m[0].toUpperCase()}${m.slice(1)}</h3><ul>${agentes.map((a) => `<li><b>${escapar(a.nombre)}</b><span>${escapar(a.texto)}</span></li>`).join("")}</ul></div>`;
}).join("\n  ");
const comandos = cosas.filter((c) => c.tipo === "Comandos").map((c) => `<div><dt>${escapar(c.nombre)}</dt><dd>${escapar(c.texto)}</dd></div>`).join("");

// Los módulos van en línea, sin import/export; «<» se escapa para que ningún texto cierre el <script>.
const enLinea = (f) => leer(LIB, "lib", f).replace(/^import .*\n/gm, "").replace(/^export /gm, "");
const script = [enLinea("requisitos.mjs"), enLinea("tui.mjs"), `const DATOS = ${JSON.stringify(datos).replace(/</g, "\\u003c")};`, leer(WEB, "pagina.js")].join("\n");
// Que falle aquí, y no en el navegador, si juntar los ficheros deja algo roto o un nombre repetido.
const revision = spawnSync(process.execPath, ["--input-type=module", "--check"], { input: script, encoding: "utf8" });
if (revision.status !== 0) throw new Error(`El script de la página no compila:\n${revision.stderr}`);
const fuente = (f) => `data:font/woff2;base64,${fs.readFileSync(path.join(WEB, "fuentes", f)).toString("base64")}`;

const huecos = { OVERPASS_MONO: fuente("overpass-mono.woff2"), OVERPASS: fuente("overpass.woff2"), CASOS: String(casos), MODELOS: modelos, COMANDOS: comandos, VERSION: ver, SCRIPT: script };
const html = leer(WEB, "plantilla.html").replace(/__([A-Z_]+)__/g, (_, k) => {
  if (!(k in huecos)) throw new Error(`Hueco sin datos: ${k}`);
  return huecos[k];
});
const salida = path.join(WEB, "dist");
fs.mkdirSync(salida, { recursive: true });
fs.writeFileSync(path.join(salida, "index.html"), html);
console.log(`✓ web/dist/index.html (${Math.round(html.length / 1024)} KB, ${casos} casos)`);
