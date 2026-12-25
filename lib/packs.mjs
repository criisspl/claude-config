// claude-config core: pack catalog, detection and installation into a project.
// No dependencies: just Node (>= 20).
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { withRequirements } from "./requirements.mjs";

export { withRequirements };

export const LOCK = ".claude/claude-config.json";
export const START = "<!-- claude-config:inicio · do not edit this block: it is managed by claude-config -->";
export const END = "<!-- claude-config:fin -->";
// The start marker is matched by its prefix, so blocks written with an older note (Spanish) are replaced too.
const START_PREFIX = "<!-- claude-config:inicio";
const FOLDERS = ["skills", "agents", "commands"];

const sha = (text) => createHash("sha256").update(text).digest("hex");
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));

export function version(lib) {
  return fs.readFileSync(path.join(lib, "VERSION"), "utf8").trim();
}

/** All the packs in `lib/packs`, by id. */
export function catalog(lib) {
  const dir = path.join(lib, "packs");
  const res = {};
  if (!fs.existsSync(dir)) return res;
  for (const id of fs.readdirSync(dir).sort()) {
    const f = path.join(dir, id, "pack.json");
    if (!fs.existsSync(f)) continue;
    const p = readJson(f);
    res[id] = { id, descripcion: p.descripcion ?? "", detecta: p.detecta ?? [], requiere: p.requiere ?? [], dir: path.dirname(f) };
  }
  return res;
}

function npmDependencies(project) {
  const f = path.join(project, "package.json");
  if (!fs.existsSync(f)) return new Set();
  const pkg = readJson(f);
  const fields = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];
  return new Set(fields.flatMap((c) => Object.keys(pkg[c] ?? {})));
}

function matches(rule, project, deps) {
  if (rule.npm) return deps.has(rule.npm);
  if (rule.fichero) {
    const f = path.join(project, rule.fichero);
    if (!fs.existsSync(f)) return false;
    if (!rule.contiene) return true;
    return fs.statSync(f).isFile() && new RegExp(rule.contiene).test(fs.readFileSync(f, "utf8"));
  }
  return false;
}

/** Ids of the packs whose detection rules match the project. */
export function detect(project, cat) {
  const deps = npmDependencies(project);
  const ids = Object.values(cat)
    .filter((p) => p.detecta.some((r) => matches(r, project, deps)))
    .map((p) => p.id);
  return withRequirements(ids, cat);
}

function walk(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const f = path.join(dir, e.name);
    return e.isDirectory() ? walk(f, base) : [path.relative(base, f)];
  });
}

/** Files a pack installs: destination relative to the project → source. */
export function filesOf(pack) {
  const res = {};
  for (const c of FOLDERS) {
    for (const rel of walk(path.join(pack.dir, c))) {
      res[path.posix.join(".claude", c, ...rel.split(path.sep))] = path.join(pack.dir, c, rel);
    }
  }
  return res;
}

export function readLock(project) {
  const f = path.join(project, LOCK);
  return fs.existsSync(f) ? readJson(f) : null;
}

function block(ids, cat, ver) {
  const parts = ids
    .map((id) => {
      const f = path.join(cat[id].dir, "claude.md");
      return fs.existsSync(f) ? `### ${id}\n\n${fs.readFileSync(f, "utf8").trim()}` : null;
    })
    .filter(Boolean);
  // Blank lines around the comments: that way the block already looks the way prettier leaves it.
  return [START, "", `## Pack rules (claude-config v${ver})`, "", parts.join("\n\n"), "", END].join("\n");
}

/** What is installed in .claude/ is managed by claude-config: keep the project's formatter off it. */
function ignoreInPrettier(project) {
  const f = path.join(project, ".prettierignore");
  if (!fs.existsSync(f)) return false;
  const text = fs.readFileSync(f, "utf8");
  if (text.split(/\r?\n/).some((l) => [".claude", ".claude/", "/.claude", "/.claude/"].includes(l.trim()))) return false;
  fs.writeFileSync(f, text.replace(/\n?$/, "\n") + ".claude/\n");
  return true;
}

/** Same for oxfmt: adds .claude/ to ignorePatterns in .oxfmtrc.json (.jsonc, with comments, is left alone). */
function ignoreInOxfmt(project) {
  const f = path.join(project, ".oxfmtrc.json");
  if (!fs.existsSync(f)) return false;
  const text = fs.readFileSync(f, "utf8");
  let cfg;
  try {
    cfg = JSON.parse(text);
  } catch {
    return false;
  }
  if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) return false;
  if (cfg.ignorePatterns !== undefined && !Array.isArray(cfg.ignorePatterns)) return false;
  const patterns = cfg.ignorePatterns ?? [];
  if (patterns.some((p) => [".claude", ".claude/", "/.claude", "/.claude/", ".claude/**"].includes(p))) return false;
  cfg.ignorePatterns = [...patterns, ".claude/"];
  // Keeps the file's indentation and line endings so the diff stays within ignorePatterns
  const indent = text.match(/^([ \t]+)"/m)?.[1] ?? 2;
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  fs.writeFileSync(f, JSON.stringify(cfg, null, indent).replace(/\n/g, eol) + eol);
  return true;
}

function writeClaudeMd(project, lib, ids, cat, ver) {
  const f = path.join(project, "CLAUDE.md");
  const template = path.join(lib, "templates", "CLAUDE.project.md");
  let text = fs.existsSync(f) ? fs.readFileSync(f, "utf8") : fs.existsSync(template) ? fs.readFileSync(template, "utf8") : "# CLAUDE.md\n";
  const i = text.indexOf(START_PREFIX);
  const j = text.indexOf(END);
  if (i !== -1 && j > i) text = (text.slice(0, i).trimEnd() + "\n" + text.slice(j + END.length).trimStart()).trimEnd() + "\n";
  if (ids.length) text = text.trimEnd() + "\n\n" + block(ids, cat, ver) + "\n";
  fs.writeFileSync(f, text);
}

function removeEmptyFolders(dir, limit) {
  while (dir.startsWith(limit) && dir !== limit && fs.existsSync(dir) && fs.readdirSync(dir).length === 0) {
    fs.rmdirSync(dir);
    dir = path.dirname(dir);
  }
}

/**
 * Leaves installed in `project` exactly the `ids` packs (plus their requirements) of the current `lib` version.
 * Never overwrites or deletes a file the person has changed: writes the new one next to it as `<file>.nuevo`.
 */
export function apply(project, lib, ids) {
  const cat = catalog(lib);
  const unknown = ids.filter((id) => !cat[id]);
  if (unknown.length) throw new Error(`Unknown packs: ${unknown.join(", ")}`);
  const chosen = withRequirements(ids, cat);
  const ver = version(lib);
  const previous = readLock(project)?.ficheros ?? {};
  const wanted = Object.assign({}, ...chosen.map((id) => filesOf(cat[id])));
  const summary = { written: [], conflicts: [], deleted: [], kept: [] };
  const files = {};

  for (const [rel, source] of Object.entries(wanted)) {
    const target = path.join(project, rel);
    const fresh = fs.readFileSync(source);
    const newHash = sha(fresh);
    if (fs.existsSync(target)) {
      const current = sha(fs.readFileSync(target));
      const touched = previous[rel] ? current !== previous[rel] : true;
      if (current === newHash) {
        files[rel] = newHash;
        continue;
      }
      if (touched) {
        fs.writeFileSync(target + ".nuevo", fresh);
        summary.conflicts.push(rel);
        files[rel] = previous[rel] ?? current;
        continue;
      }
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, fresh);
    summary.written.push(rel);
    files[rel] = newHash;
  }

  for (const [rel, hash] of Object.entries(previous)) {
    if (wanted[rel]) continue;
    const target = path.join(project, rel);
    if (!fs.existsSync(target)) continue;
    if (sha(fs.readFileSync(target)) === hash) {
      fs.rmSync(target);
      removeEmptyFolders(path.dirname(target), path.join(project, ".claude"));
      summary.deleted.push(rel);
    } else {
      summary.kept.push(rel);
    }
  }

  writeClaudeMd(project, lib, chosen, cat, ver);
  if (chosen.length && ignoreInPrettier(project)) summary.written.push(".prettierignore (+ .claude/)");
  if (chosen.length && ignoreInOxfmt(project)) summary.written.push(".oxfmtrc.json (+ .claude/)");
  fs.mkdirSync(path.join(project, ".claude"), { recursive: true });
  fs.writeFileSync(path.join(project, LOCK), JSON.stringify({ version: ver, paquetes: chosen, ficheros: files }, null, 2) + "\n");
  return { ...summary, paquetes: chosen, version: ver };
}

/** Installed files the person has changed since the last installation. */
export function modified(project) {
  const lock = readLock(project);
  if (!lock) return [];
  return Object.entries(lock.ficheros).filter(([rel, hash]) => {
    const f = path.join(project, rel);
    return fs.existsSync(f) && sha(fs.readFileSync(f)) !== hash;
  }).map(([rel]) => rel);
}

const field = (text, name) => text.match(new RegExp(`^${name}: *"?(.*?)"?$`, "m"))?.[1] ?? "";

/** What gets installed in ~/.claude: commands (skills) and agents, with what they are for (lib/purposes.json). */
export function library(lib) {
  const purposes = readJson(path.join(lib, "lib", "purposes.json"));
  const read = (type, f) => {
    const text = fs.readFileSync(f, "utf8");
    const name = (type === "Commands" ? "/" : "") + field(text, "name");
    return { type, name, model: field(text, "model"), text: purposes[name] ?? field(text, "description") };
  };
  const dir = (d) => (fs.existsSync(path.join(lib, d)) ? fs.readdirSync(path.join(lib, d)).sort() : []);
  return [
    ...dir("skills").map((n) => path.join(lib, "skills", n, "SKILL.md")).filter((f) => fs.existsSync(f)).map((f) => read("Commands", f)),
    ...dir("agents").filter((n) => n.endsWith(".md")).map((n) => read("Agents", path.join(lib, "agents", n))),
  ];
}

/** CHANGELOG sections after `since` and up to `to` (inclusive). */
export function changesBetween(lib, since, to) {
  const f = path.join(lib, "CHANGELOG.md");
  if (!fs.existsSync(f)) return "";
  const sections = fs.readFileSync(f, "utf8").split(/^(?=## )/m).filter((s) => s.startsWith("## "));
  const num = (v) => v.split(".").map(Number);
  const newer = (a, b) => {
    const [x, y] = [num(a), num(b)];
    for (let k = 0; k < 3; k++) if (x[k] !== y[k]) return x[k] > y[k];
    return false;
  };
  return sections
    .filter((s) => {
      const v = s.match(/^## \[?v?(\d+\.\d+\.\d+)/)?.[1];
      return v && (!since || newer(v, since)) && !newer(v, to);
    })
    .join("")
    .trim();
}
