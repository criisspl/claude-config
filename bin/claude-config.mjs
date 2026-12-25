#!/usr/bin/env node
// claude-config: installs into a project the packs of skills, agents and rules that match its tech stack.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { apply, library, changesBetween, catalog, detect, readLock, modified, version } from "../lib/packs.mjs";
import { open } from "../lib/terminal.mjs";

const LIB = path.resolve(path.dirname(fs.realpathSync(fileURLToPath(import.meta.url))), "..");
const HELP = `Usage: claude-config <command> [options]

  ui                  Interactive interface (also with no command): packs, status, library and what's new
  init [--only a,b]   Detects the project's tech stack and installs its packs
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
let project = process.cwd();
const iC = args.indexOf("-C");
if (iC !== -1) {
  project = path.resolve(args[iC + 1] ?? ".");
  args.splice(iC, 2);
}
// With no command in a terminal, the interface; in scripts and pipes, the help.
const [cmd = process.stdin.isTTY && process.stdout.isTTY ? "ui" : undefined, ...rest] = args;

const reportLines = (r) => [
  `✓ claude-config v${r.version} · packs: ${r.paquetes.join(", ") || "none"}`,
  ...r.written.map((f) => `  + ${f}`),
  ...r.deleted.map((f) => `  - ${f}`),
  ...r.conflicts.map((f) => `  ⚠ you changed ${f}: the new version is in ${f}.nuevo`),
  ...r.kept.map((f) => `  ⚠ ${f} no longer belongs to any pack, but you changed it: not deleting it`),
  "  CLAUDE.md updated (claude-config block). Review and commit the changes.",
];
const report = (r) => console.log(reportLines(r).join("\n"));

/** REVIEW.md: guide for /code-review; copied once and owned by the project (claude-config does not manage it). */
function copyReview() {
  const review = path.join(project, "REVIEW.md");
  if (fs.existsSync(review)) return [];
  fs.copyFileSync(path.join(LIB, "templates", "REVIEW.md"), review);
  return ["+ REVIEW.md (followed by /code-review: adapt it to the project)"];
}

function noLock() {
  console.error("This project doesn't use claude-config yet: run `claude-config init`.");
  process.exit(1);
}

const git = (...a) => execFileSync("git", ["-C", LIB, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

/** Moves the library to the latest published version (vX.Y.Z tag); with no tags, to the tip of main. */
function updateLibrary() {
  git("fetch", "--tags", "--quiet", "origin");
  const tags = git("tag", "-l", "v*", "--sort=-v:refname").split("\n").filter(Boolean);
  if (tags.length) git("-c", "advice.detachedHead=false", "checkout", "--quiet", tags[0]);
  else git("pull", "--ff-only", "--quiet");
}

try {
  const cat = catalog(LIB);
  switch (cmd) {
    case "ui": {
      if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error("`claude-config ui` needs an interactive terminal.");
      const read = () => ({
        project: project,
        version: version(LIB),
        cat,
        lock: readLock(project),
        detected: detect(project, cat),
        modified: modified(project),
        library: library(LIB),
        news: changesBetween(LIB, "", version(LIB)).split("\n").filter(Boolean),
      });
      const install = (ids) => {
        const fresh = !readLock(project);
        return [...reportLines(apply(project, LIB, ids)), ...(fresh ? copyReview() : [])];
      };
      if ((await open({ read, install })) === "update") {
        execFileSync(process.execPath, [path.join(LIB, "bin", "claude-config.mjs"), "-C", project, "update"], { stdio: "inherit" });
      }
      break;
    }
    case "init": {
      if (readLock(project)) {
        console.log("It already uses claude-config: use `claude-config add`, `remove` or `update`.");
        break;
      }
      const iOnly = rest.findIndex((a) => a === "--only" || a === "--solo");
      const ids = iOnly !== -1 ? (rest[iOnly + 1] ?? "").split(",").filter(Boolean) : detect(project, cat);
      console.log(ids.length ? `Detected: ${ids.join(", ")}` : "No technology from the catalog detected (`claude-config list`).");
      report(apply(project, LIB, ids));
      for (const l of copyReview()) console.log(l);
      break;
    }
    case "add":
    case "remove": {
      const lock = readLock(project) ?? noLock();
      if (!rest.length) throw new Error(`Say which packs: claude-config ${cmd} <pack...>`);
      const ids = cmd === "add" ? [...lock.paquetes, ...rest] : lock.paquetes.filter((p) => !rest.includes(p));
      report(apply(project, LIB, ids));
      // The lock moves to the library version: if it was behind, show what changed.
      if (lock.version !== version(LIB)) console.log(`\nWhat's new since v${lock.version}:\n\n${changesBetween(LIB, lock.version, version(LIB))}`);
      break;
    }
    case "update": {
      const lock = readLock(project);
      const before = version(LIB);
      updateLibrary();
      // The global setup (~/.claude): links new skills and agents and removes retired ones.
      console.log("Global:");
      execFileSync("bash", [path.join(LIB, "install.sh"), "--links-only"], { stdio: "inherit" });
      if (!lock) {
        const now = version(LIB);
        console.log(now === before ? `✓ You already had the latest version (v${now}).` : `✓ claude-config v${before} → v${now}\n\n${changesBetween(LIB, before, now)}`);
        console.log("(Outside a claude-config project only the global setup is updated.)");
        break;
      }
      // Applied with the freshly downloaded code, in case the command itself changed.
      execFileSync(process.execPath, [path.join(LIB, "bin", "claude-config.mjs"), "-C", project, "apply"], { stdio: "inherit" });
      const latest = version(LIB);
      if (latest !== lock.version) console.log(`\nWhat's new since v${lock.version}:\n\n${changesBetween(LIB, lock.version, latest)}`);
      else console.log("You already had the latest version.");
      break;
    }
    case "apply":
    case "aplicar": { // 1.x name, still called by the `update` of 1.x installs
      const lock = readLock(project) ?? noLock();
      report(apply(project, LIB, lock.paquetes.filter((p) => cat[p])));
      const suggested = detect(project, cat).filter((p) => !lock.paquetes.includes(p));
      if (suggested.length) console.log(`  Detected and not installed: ${suggested.join(", ")} (claude-config add ...)`);
      break;
    }
    case "status": {
      const lock = readLock(project) ?? noLock();
      let published = "";
      try {
        const tags = git("ls-remote", "--tags", "--refs", "origin", "v*").match(/v\d+\.\d+\.\d+/g) ?? [];
        const num = (t) => t.slice(1).split(".").map(Number);
        tags.sort((a, b) => num(b).reduce((r, x, i) => r || x - num(a)[i], 0));
        if (tags[0]) published = ` · latest published: ${tags[0]}`;
        if (tags[0] && tags[0] !== `v${lock.version}`) published += " (run `claude-config update`)";
      } catch {
        // No network or no remote: report only local information.
      }
      console.log(`Project: v${lock.version} · library: v${version(LIB)}${published}`);
      console.log(`Packs: ${lock.paquetes.join(", ") || "none"}`);
      const mod = modified(project);
      if (mod.length) console.log(`Modified by hand: ${mod.join(", ")}`);
      const suggested = detect(project, cat).filter((p) => !lock.paquetes.includes(p));
      if (suggested.length) console.log(`Detected and not installed: ${suggested.join(", ")}`);
      break;
    }
    case "check": {
      const lock = readLock(project) ?? noLock();
      const problems = modified(project).map((f) => `modified by hand: ${f}`);
      if (lock.version !== version(LIB)) problems.push(`the project is on v${lock.version} and the library on v${version(LIB)} (claude-config apply)`);
      const suggested = detect(project, cat).filter((p) => !lock.paquetes.includes(p));
      if (suggested.length) console.log(`  Note: detected and not installed: ${suggested.join(", ")} (claude-config add ...)`);
      if (problems.length) {
        console.error(problems.map((p) => `✗ ${p}`).join("\n"));
        process.exit(1);
      }
      console.log("✓ claude-config up to date");
      break;
    }
    case "list": {
      const installed = readLock(project)?.paquetes ?? [];
      const detected = detect(project, cat);
      for (const p of Object.values(cat)) {
        const mark = installed.includes(p.id) ? "✓" : detected.includes(p.id) ? "·" : " ";
        console.log(`${mark} ${p.id.padEnd(20)} ${p.descripcion}`);
      }
      break;
    }
    case "version":
    case "--version":
      console.log(version(LIB));
      break;
    default:
      console.log(HELP);
      if (cmd && cmd !== "help" && cmd !== "--help") process.exit(1);
  }
} catch (e) {
  console.error(`✗ ${e.message}`);
  process.exit(1);
}
