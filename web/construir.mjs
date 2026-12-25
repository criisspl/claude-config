#!/usr/bin/env node
// Generates the presentation page at web/dist/index.html: a single file, with no dependencies or CDNs.
// The data comes from the repo (packs, agents, commands, version) and the cover answers come from running the hooks.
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
  { texto: "read package-lock.json", hook: "read-guard", entrada: { file_path: "/p/package-lock.json" }, bloquea: true },
  { texto: "git status", hook: "git-safety", entrada: { command: "git status" }, bloquea: false },
];

const EJEMPLOS = {
  "next-shop": ["next", "react", "typescript", "tailwindcss", "zod", "@playwright/test"],
  "react-dashboard": ["react", "vite", "typescript", "vitest", "@supabase/supabase-js", "oxlint"],
  "svelte-app": ["svelte", "vite", "typescript", "vitest", "wrangler", "idb"],
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pagina-"));

function ejecutarHook({ texto, hook, entrada, bloquea }) {
  const r = spawnSync("bash", [path.join(LIB, "hooks", `${hook}.sh`)], {
    input: JSON.stringify({ tool_input: entrada, cwd: tmp }), cwd: tmp, encoding: "utf8", env: { ...process.env, HOME: tmp },
  });
  if ((r.status === 2) !== bloquea) throw new Error(`${hook} should ${bloquea ? "block" : "allow"} "${texto}" (exit ${r.status}: ${r.stderr})`);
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
  const agentes = cosas.filter((c) => c.tipo === "Agents" && c.modelo === m);
  return `<div class="modelo"><h3>${m[0].toUpperCase()}${m.slice(1)}</h3><ul>${agentes.map((a) => `<li><b>${escapar(a.nombre)}</b><span>${escapar(a.texto)}</span></li>`).join("")}</ul></div>`;
}).join("\n  ");
const comandos = cosas.filter((c) => c.tipo === "Commands").map((c) => `<div><dt>${escapar(c.nombre)}</dt><dd>${escapar(c.texto)}</dd></div>`).join("");

// The modules are inlined, without import/export; "<" is escaped so no text can close the <script>.
const enLinea = (f) => leer(LIB, "lib", f).replace(/^import .*\n/gm, "").replace(/^export /gm, "");
const script = [enLinea("requisitos.mjs"), enLinea("tui.mjs"), `const DATOS = ${JSON.stringify(datos).replace(/</g, "\\u003c")};`, leer(WEB, "pagina.js")].join("\n");
// Fail here, not in the browser, if joining the files leaves something broken or a duplicated name.
const revision = spawnSync(process.execPath, ["--input-type=module", "--check"], { input: script, encoding: "utf8" });
if (revision.status !== 0) throw new Error(`The page script does not compile:\n${revision.stderr}`);
const fuente = (f) => `data:font/woff2;base64,${fs.readFileSync(path.join(WEB, "fuentes", f)).toString("base64")}`;

const huecos = { OVERPASS_MONO: fuente("overpass-mono.woff2"), OVERPASS: fuente("overpass.woff2"), CASOS: String(casos), MODELOS: modelos, COMANDOS: comandos, VERSION: ver, SCRIPT: script };
const html = leer(WEB, "plantilla.html").replace(/__([A-Z_]+)__/g, (_, k) => {
  if (!(k in huecos)) throw new Error(`Placeholder without data: ${k}`);
  return huecos[k];
});
const salida = path.join(WEB, "dist");
fs.mkdirSync(salida, { recursive: true });
fs.writeFileSync(path.join(salida, "index.html"), html);
console.log(`✓ web/dist/index.html (${Math.round(html.length / 1024)} KB, ${casos} cases)`);
