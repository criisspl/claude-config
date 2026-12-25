#!/usr/bin/env node
// claude-config: installs into a project the packs of skills, agents and rules that match its tech stack.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { aplicar, biblioteca, cambiosEntre, catalogo, detectar, leerLock, modificados, version } from "../lib/paquetes.mjs";
import { abrir } from "../lib/terminal.mjs";

const LIB = path.resolve(path.dirname(fs.realpathSync(fileURLToPath(import.meta.url))), "..");
const AYUDA = `Usage: claude-config <command> [options]

  ui                  Interactive interface (also with no command): packs, status, library and what's new
  init [--solo a,b]   Detects the project's tech stack and installs its packs
  add <pack...>       Adds packs
  remove <pack...>    Removes packs (never deletes what you have modified)
  update              Downloads the latest published version, updates the global setup (~/.claude)
                      and, inside a project, its packs
  status              Installed version, packs, modified files and suggested packs
  check               For CI: exits 1 if files were edited by hand or the project is behind the library
  list                Available packs (✓ installed, · detected)
  version             Library version

Options: -C <dir> to work on another project (defaults to the current folder).`;

const args = process.argv.slice(2);
let proyecto = process.cwd();
const iC = args.indexOf("-C");
if (iC !== -1) {
  proyecto = path.resolve(args[iC + 1] ?? ".");
  args.splice(iC, 2);
}
// With no command in a terminal, the interface; in scripts and pipes, the help.
const [cmd = process.stdin.isTTY && process.stdout.isTTY ? "ui" : undefined, ...resto] = args;

const lineasInforme = (r) => [
  `✓ claude-config v${r.version} · packs: ${r.paquetes.join(", ") || "none"}`,
  ...r.escritos.map((f) => `  + ${f}`),
  ...r.borrados.map((f) => `  - ${f}`),
  ...r.conflictos.map((f) => `  ⚠ you changed ${f}: the new version is in ${f}.nuevo`),
  ...r.conservados.map((f) => `  ⚠ ${f} no longer belongs to any pack, but you changed it: not deleting it`),
  "  CLAUDE.md updated (claude-config block). Review and commit the changes.",
];
const informar = (r) => console.log(lineasInforme(r).join("\n"));

/** REVIEW.md: guide for /code-review; copied once and owned by the project (claude-config does not manage it). */
function copiarReview() {
  const review = path.join(proyecto, "REVIEW.md");
  if (fs.existsSync(review)) return [];
  fs.copyFileSync(path.join(LIB, "templates", "REVIEW.md"), review);
  return ["+ REVIEW.md (followed by /code-review: adapt it to the project)"];
}

function sinLock() {
  console.error("This project doesn't use claude-config yet: run `claude-config init`.");
  process.exit(1);
}

const git = (...a) => execFileSync("git", ["-C", LIB, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

/** Moves the library to the latest published version (vX.Y.Z tag); with no tags, to the tip of main. */
function actualizarLibreria() {
  git("fetch", "--tags", "--quiet", "origin");
  const tags = git("tag", "-l", "v*", "--sort=-v:refname").split("\n").filter(Boolean);
  if (tags.length) git("-c", "advice.detachedHead=false", "checkout", "--quiet", tags[0]);
  else git("pull", "--ff-only", "--quiet");
}

try {
  const cat = catalogo(LIB);
  switch (cmd) {
    case "ui": {
      if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error("`claude-config ui` needs an interactive terminal.");
      const leer = () => ({
        proyecto,
        version: version(LIB),
        cat,
        lock: leerLock(proyecto),
        detectados: detectar(proyecto, cat),
        modificados: modificados(proyecto),
        biblioteca: biblioteca(LIB),
        novedades: cambiosEntre(LIB, "", version(LIB)).split("\n").filter(Boolean),
      });
      const instalar = (ids) => {
        const nuevo = !leerLock(proyecto);
        return [...lineasInforme(aplicar(proyecto, LIB, ids)), ...(nuevo ? copiarReview() : [])];
      };
      if ((await abrir({ leer, instalar })) === "actualizar") {
        execFileSync(process.execPath, [path.join(LIB, "bin", "claude-config.mjs"), "-C", proyecto, "update"], { stdio: "inherit" });
      }
      break;
    }
    case "init": {
      if (leerLock(proyecto)) {
        console.log("It already uses claude-config: use `claude-config add`, `remove` or `update`.");
        break;
      }
      const iSolo = resto.indexOf("--solo");
      const ids = iSolo !== -1 ? (resto[iSolo + 1] ?? "").split(",").filter(Boolean) : detectar(proyecto, cat);
      console.log(ids.length ? `Detected: ${ids.join(", ")}` : "No technology from the catalog detected (`claude-config list`).");
      informar(aplicar(proyecto, LIB, ids));
      for (const l of copiarReview()) console.log(l);
      break;
    }
    case "add":
    case "remove": {
      const lock = leerLock(proyecto) ?? sinLock();
      if (!resto.length) throw new Error(`Say which packs: claude-config ${cmd} <pack...>`);
      const ids = cmd === "add" ? [...lock.paquetes, ...resto] : lock.paquetes.filter((p) => !resto.includes(p));
      informar(aplicar(proyecto, LIB, ids));
      // The lock moves to the library version: if it was behind, show what changed.
      if (lock.version !== version(LIB)) console.log(`\nWhat's new since v${lock.version}:\n\n${cambiosEntre(LIB, lock.version, version(LIB))}`);
      break;
    }
    case "update": {
      const lock = leerLock(proyecto);
      const antes = version(LIB);
      actualizarLibreria();
      // The global setup (~/.claude): links new skills and agents and removes retired ones.
      console.log("Global:");
      execFileSync("bash", [path.join(LIB, "install.sh"), "--solo-enlaces"], { stdio: "inherit" });
      if (!lock) {
        const ahora = version(LIB);
        console.log(ahora === antes ? `✓ You already had the latest version (v${ahora}).` : `✓ claude-config v${antes} → v${ahora}\n\n${cambiosEntre(LIB, antes, ahora)}`);
        console.log("(Outside a claude-config project only the global setup is updated.)");
        break;
      }
      // Applied with the freshly downloaded code, in case the command itself changed.
      execFileSync(process.execPath, [path.join(LIB, "bin", "claude-config.mjs"), "-C", proyecto, "aplicar"], { stdio: "inherit" });
      const nueva = version(LIB);
      if (nueva !== lock.version) console.log(`\nWhat's new since v${lock.version}:\n\n${cambiosEntre(LIB, lock.version, nueva)}`);
      else console.log("You already had the latest version.");
      break;
    }
    case "aplicar": {
      const lock = leerLock(proyecto) ?? sinLock();
      informar(aplicar(proyecto, LIB, lock.paquetes.filter((p) => cat[p])));
      const sugeridos = detectar(proyecto, cat).filter((p) => !lock.paquetes.includes(p));
      if (sugeridos.length) console.log(`  Detected and not installed: ${sugeridos.join(", ")} (claude-config add ...)`);
      break;
    }
    case "status": {
      const lock = leerLock(proyecto) ?? sinLock();
      let publicada = "";
      try {
        const tags = git("ls-remote", "--tags", "--refs", "origin", "v*").match(/v\d+\.\d+\.\d+/g) ?? [];
        const num = (t) => t.slice(1).split(".").map(Number);
        tags.sort((a, b) => num(b).reduce((r, x, i) => r || x - num(a)[i], 0));
        if (tags[0]) publicada = ` · latest published: ${tags[0]}`;
        if (tags[0] && tags[0] !== `v${lock.version}`) publicada += " (run `claude-config update`)";
      } catch {
        // No network or no remote: report only local information.
      }
      console.log(`Project: v${lock.version} · library: v${version(LIB)}${publicada}`);
      console.log(`Packs: ${lock.paquetes.join(", ") || "none"}`);
      const mod = modificados(proyecto);
      if (mod.length) console.log(`Modified by hand: ${mod.join(", ")}`);
      const sugeridos = detectar(proyecto, cat).filter((p) => !lock.paquetes.includes(p));
      if (sugeridos.length) console.log(`Detected and not installed: ${sugeridos.join(", ")}`);
      break;
    }
    case "check": {
      const lock = leerLock(proyecto) ?? sinLock();
      const problemas = modificados(proyecto).map((f) => `modified by hand: ${f}`);
      if (lock.version !== version(LIB)) problemas.push(`the project is on v${lock.version} and the library on v${version(LIB)} (claude-config aplicar)`);
      const sugeridos = detectar(proyecto, cat).filter((p) => !lock.paquetes.includes(p));
      if (sugeridos.length) console.log(`  Note: detected and not installed: ${sugeridos.join(", ")} (claude-config add ...)`);
      if (problemas.length) {
        console.error(problemas.map((p) => `✗ ${p}`).join("\n"));
        process.exit(1);
      }
      console.log("✓ claude-config up to date");
      break;
    }
    case "list": {
      const instalados = leerLock(proyecto)?.paquetes ?? [];
      const detectados = detectar(proyecto, cat);
      for (const p of Object.values(cat)) {
        const marca = instalados.includes(p.id) ? "✓" : detectados.includes(p.id) ? "·" : " ";
        console.log(`${marca} ${p.id.padEnd(20)} ${p.descripcion}`);
      }
      break;
    }
    case "version":
    case "--version":
      console.log(version(LIB));
      break;
    default:
      console.log(AYUDA);
      if (cmd && cmd !== "help" && cmd !== "--help") process.exit(1);
  }
} catch (e) {
  console.error(`✗ ${e.message}`);
  process.exit(1);
}
