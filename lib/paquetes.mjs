// claude-config core: pack catalog, detection and installation into a project.
// No dependencies: just Node (>= 20).
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { conRequisitos } from "./requisitos.mjs";

export { conRequisitos };

export const LOCK = ".claude/claude-config.json";
export const INICIO = "<!-- claude-config:inicio · do not edit this block: it is managed by claude-config -->";
export const FIN = "<!-- claude-config:fin -->";
// The start marker is matched by its prefix, so blocks written with an older note (Spanish) are replaced too.
const PREFIJO_INICIO = "<!-- claude-config:inicio";
const CARPETAS = ["skills", "agents", "commands"];

const sha = (texto) => createHash("sha256").update(texto).digest("hex");
const leerJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));

export function version(lib) {
  return fs.readFileSync(path.join(lib, "VERSION"), "utf8").trim();
}

/** All the packs in `lib/packs`, by id. */
export function catalogo(lib) {
  const dir = path.join(lib, "packs");
  const res = {};
  if (!fs.existsSync(dir)) return res;
  for (const id of fs.readdirSync(dir).sort()) {
    const f = path.join(dir, id, "pack.json");
    if (!fs.existsSync(f)) continue;
    const p = leerJson(f);
    res[id] = { id, descripcion: p.descripcion ?? "", detecta: p.detecta ?? [], requiere: p.requiere ?? [], dir: path.dirname(f) };
  }
  return res;
}

function dependenciasNpm(proyecto) {
  const f = path.join(proyecto, "package.json");
  if (!fs.existsSync(f)) return new Set();
  const pkg = leerJson(f);
  const campos = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];
  return new Set(campos.flatMap((c) => Object.keys(pkg[c] ?? {})));
}

function cumple(regla, proyecto, deps) {
  if (regla.npm) return deps.has(regla.npm);
  if (regla.fichero) {
    const f = path.join(proyecto, regla.fichero);
    if (!fs.existsSync(f)) return false;
    if (!regla.contiene) return true;
    return fs.statSync(f).isFile() && new RegExp(regla.contiene).test(fs.readFileSync(f, "utf8"));
  }
  return false;
}

/** Ids of the packs whose detection rules match the project. */
export function detectar(proyecto, cat) {
  const deps = dependenciasNpm(proyecto);
  const ids = Object.values(cat)
    .filter((p) => p.detecta.some((r) => cumple(r, proyecto, deps)))
    .map((p) => p.id);
  return conRequisitos(ids, cat);
}

function recorrer(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const f = path.join(dir, e.name);
    return e.isDirectory() ? recorrer(f, base) : [path.relative(base, f)];
  });
}

/** Files a pack installs: destination relative to the project → source. */
export function ficherosDe(paquete) {
  const res = {};
  for (const c of CARPETAS) {
    for (const rel of recorrer(path.join(paquete.dir, c))) {
      res[path.posix.join(".claude", c, ...rel.split(path.sep))] = path.join(paquete.dir, c, rel);
    }
  }
  return res;
}

export function leerLock(proyecto) {
  const f = path.join(proyecto, LOCK);
  return fs.existsSync(f) ? leerJson(f) : null;
}

function bloque(ids, cat, ver) {
  const partes = ids
    .map((id) => {
      const f = path.join(cat[id].dir, "claude.md");
      return fs.existsSync(f) ? `### ${id}\n\n${fs.readFileSync(f, "utf8").trim()}` : null;
    })
    .filter(Boolean);
  // Blank lines around the comments: that way the block already looks the way prettier leaves it.
  return [INICIO, "", `## Pack rules (claude-config v${ver})`, "", partes.join("\n\n"), "", FIN].join("\n");
}

/** What is installed in .claude/ is managed by claude-config: keep the project's formatter off it. */
function ignorarEnPrettier(proyecto) {
  const f = path.join(proyecto, ".prettierignore");
  if (!fs.existsSync(f)) return false;
  const texto = fs.readFileSync(f, "utf8");
  if (texto.split(/\r?\n/).some((l) => [".claude", ".claude/", "/.claude", "/.claude/"].includes(l.trim()))) return false;
  fs.writeFileSync(f, texto.replace(/\n?$/, "\n") + ".claude/\n");
  return true;
}

/** Same for oxfmt: adds .claude/ to ignorePatterns in .oxfmtrc.json (.jsonc, with comments, is left alone). */
function ignorarEnOxfmt(proyecto) {
  const f = path.join(proyecto, ".oxfmtrc.json");
  if (!fs.existsSync(f)) return false;
  const texto = fs.readFileSync(f, "utf8");
  let cfg;
  try {
    cfg = JSON.parse(texto);
  } catch {
    return false;
  }
  if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) return false;
  if (cfg.ignorePatterns !== undefined && !Array.isArray(cfg.ignorePatterns)) return false;
  const patrones = cfg.ignorePatterns ?? [];
  if (patrones.some((p) => [".claude", ".claude/", "/.claude", "/.claude/", ".claude/**"].includes(p))) return false;
  cfg.ignorePatterns = [...patrones, ".claude/"];
  // Keeps the file's indentation and line endings so the diff stays within ignorePatterns
  const sangria = texto.match(/^([ \t]+)"/m)?.[1] ?? 2;
  const salto = texto.includes("\r\n") ? "\r\n" : "\n";
  fs.writeFileSync(f, JSON.stringify(cfg, null, sangria).replace(/\n/g, salto) + salto);
  return true;
}

function escribirClaudeMd(proyecto, lib, ids, cat, ver) {
  const f = path.join(proyecto, "CLAUDE.md");
  const plantilla = path.join(lib, "templates", "CLAUDE.proyecto.md");
  let texto = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : fs.existsSync(plantilla) ? fs.readFileSync(plantilla, "utf8") : "# CLAUDE.md\n";
  const i = texto.indexOf(PREFIJO_INICIO);
  const j = texto.indexOf(FIN);
  if (i !== -1 && j > i) texto = (texto.slice(0, i).trimEnd() + "\n" + texto.slice(j + FIN.length).trimStart()).trimEnd() + "\n";
  if (ids.length) texto = texto.trimEnd() + "\n\n" + bloque(ids, cat, ver) + "\n";
  fs.writeFileSync(f, texto);
}

function borrarCarpetasVacias(dir, tope) {
  while (dir.startsWith(tope) && dir !== tope && fs.existsSync(dir) && fs.readdirSync(dir).length === 0) {
    fs.rmdirSync(dir);
    dir = path.dirname(dir);
  }
}

/**
 * Leaves installed in `proyecto` exactly the `ids` packs (plus their requirements) of the current `lib` version.
 * Never overwrites or deletes a file the person has changed: writes the new one next to it as `<file>.nuevo`.
 */
export function aplicar(proyecto, lib, ids) {
  const cat = catalogo(lib);
  const desconocidos = ids.filter((id) => !cat[id]);
  if (desconocidos.length) throw new Error(`Unknown packs: ${desconocidos.join(", ")}`);
  const elegidos = conRequisitos(ids, cat);
  const ver = version(lib);
  const previo = leerLock(proyecto)?.ficheros ?? {};
  const deseados = Object.assign({}, ...elegidos.map((id) => ficherosDe(cat[id])));
  const informe = { escritos: [], conflictos: [], borrados: [], conservados: [] };
  const ficheros = {};

  for (const [rel, origen] of Object.entries(deseados)) {
    const destino = path.join(proyecto, rel);
    const nuevo = fs.readFileSync(origen);
    const hashNuevo = sha(nuevo);
    if (fs.existsSync(destino)) {
      const actual = sha(fs.readFileSync(destino));
      const tocado = previo[rel] ? actual !== previo[rel] : true;
      if (actual === hashNuevo) {
        ficheros[rel] = hashNuevo;
        continue;
      }
      if (tocado) {
        fs.writeFileSync(destino + ".nuevo", nuevo);
        informe.conflictos.push(rel);
        ficheros[rel] = previo[rel] ?? actual;
        continue;
      }
    }
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, nuevo);
    informe.escritos.push(rel);
    ficheros[rel] = hashNuevo;
  }

  for (const [rel, hash] of Object.entries(previo)) {
    if (deseados[rel]) continue;
    const destino = path.join(proyecto, rel);
    if (!fs.existsSync(destino)) continue;
    if (sha(fs.readFileSync(destino)) === hash) {
      fs.rmSync(destino);
      borrarCarpetasVacias(path.dirname(destino), path.join(proyecto, ".claude"));
      informe.borrados.push(rel);
    } else {
      informe.conservados.push(rel);
    }
  }

  escribirClaudeMd(proyecto, lib, elegidos, cat, ver);
  if (elegidos.length && ignorarEnPrettier(proyecto)) informe.escritos.push(".prettierignore (+ .claude/)");
  if (elegidos.length && ignorarEnOxfmt(proyecto)) informe.escritos.push(".oxfmtrc.json (+ .claude/)");
  fs.mkdirSync(path.join(proyecto, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(proyecto, LOCK), JSON.stringify({ version: ver, paquetes: elegidos, ficheros }, null, 2) + "\n");
  return { ...informe, paquetes: elegidos, version: ver };
}

/** Installed files the person has changed since the last installation. */
export function modificados(proyecto) {
  const lock = leerLock(proyecto);
  if (!lock) return [];
  return Object.entries(lock.ficheros).filter(([rel, hash]) => {
    const f = path.join(proyecto, rel);
    return fs.existsSync(f) && sha(fs.readFileSync(f)) !== hash;
  }).map(([rel]) => rel);
}

const campo = (texto, nombre) => texto.match(new RegExp(`^${nombre}: *"?(.*?)"?$`, "m"))?.[1] ?? "";

/** What gets installed in ~/.claude: commands (skills) and agents, with what they are for (lib/para-que.json). */
export function biblioteca(lib) {
  const paraQue = leerJson(path.join(lib, "lib", "para-que.json"));
  const leer = (tipo, f) => {
    const texto = fs.readFileSync(f, "utf8");
    const nombre = (tipo === "Commands" ? "/" : "") + campo(texto, "name");
    return { tipo, nombre, modelo: campo(texto, "model"), texto: paraQue[nombre] ?? campo(texto, "description") };
  };
  const dir = (d) => (fs.existsSync(path.join(lib, d)) ? fs.readdirSync(path.join(lib, d)).sort() : []);
  return [
    ...dir("skills").map((n) => path.join(lib, "skills", n, "SKILL.md")).filter((f) => fs.existsSync(f)).map((f) => leer("Commands", f)),
    ...dir("agents").filter((n) => n.endsWith(".md")).map((n) => leer("Agents", path.join(lib, "agents", n))),
  ];
}

/** CHANGELOG sections after `desde` and up to `hasta` (inclusive). */
export function cambiosEntre(lib, desde, hasta) {
  const f = path.join(lib, "CHANGELOG.md");
  if (!fs.existsSync(f)) return "";
  const secciones = fs.readFileSync(f, "utf8").split(/^(?=## )/m).filter((s) => s.startsWith("## "));
  const num = (v) => v.split(".").map(Number);
  const mayor = (a, b) => {
    const [x, y] = [num(a), num(b)];
    for (let k = 0; k < 3; k++) if (x[k] !== y[k]) return x[k] > y[k];
    return false;
  };
  return secciones
    .filter((s) => {
      const v = s.match(/^## \[?v?(\d+\.\d+\.\d+)/)?.[1];
      return v && (!desde || mayor(v, desde)) && !mayor(v, hasta);
    })
    .join("")
    .trim();
}
