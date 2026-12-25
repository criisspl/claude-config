#!/usr/bin/env node
// Generates the presentation page at web/dist/index.html: a single file, with no dependencies or CDNs.
// The data comes from the repo (packs, agents, commands, version) and the cover answers come from running the hooks.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { library, changesBetween, catalog, detect, filesOf, version } from "../lib/packs.mjs";
import { figure, JOBS } from "./crew.mjs";

const WEB = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.join(WEB, "..");
const read = (...p) => fs.readFileSync(path.join(...p), "utf8");
const escapeHtml = (t) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const CHECKS = [
  { text: "git push --force", hook: "git-safety", input: { command: "git push --force" }, blocks: true },
  { text: "git push origin main", hook: "git-safety", input: { command: "git push origin main" }, blocks: true },
  { text: "git reset --hard HEAD~3", hook: "git-safety", input: { command: "git reset --hard HEAD~3" }, blocks: true },
  { text: "read package-lock.json", hook: "read-guard", input: { file_path: "/p/package-lock.json" }, blocks: true },
  { text: "git status", hook: "git-safety", input: { command: "git status" }, blocks: false },
];

const EXAMPLES = {
  "next-shop": ["next", "react", "typescript", "tailwindcss", "zod", "@playwright/test"],
  "react-dashboard": ["react", "vite", "typescript", "vitest", "@supabase/supabase-js", "oxlint"],
  "svelte-app": ["svelte", "vite", "typescript", "vitest", "wrangler", "idb"],
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "page-"));

function runHook({ text, hook, input, blocks }) {
  const r = spawnSync("bash", [path.join(LIB, "hooks", `${hook}.sh`)], {
    input: JSON.stringify({ tool_input: input, cwd: tmp }), cwd: tmp, encoding: "utf8", env: { ...process.env, HOME: tmp },
  });
  if ((r.status === 2) !== blocks) throw new Error(`${hook} should ${blocks ? "block" : "allow"} "${text}" (exit ${r.status}: ${r.stderr})`);
  return { text, hook, blocks, message: blocks ? r.stderr.trim() : "" };
}

function example([name, deps]) {
  const dir = path.join(tmp, name);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ dependencies: Object.fromEntries(deps.map((d) => [d, "*"])) }));
  return { name, detected: detect(dir, cat) };
}

const cat = catalog(LIB);
const ver = version(LIB);
const entries = library(LIB);
const cases = ["commands.tsv", "secrets.tsv"].flatMap((f) => read(LIB, "tests", "redteam", f).split("\n")).filter((l) => l && !l.startsWith("#")).length;
const data = {
  checks: CHECKS.map(runHook),
  jobs: JOBS,
  examples: Object.entries(EXAMPLES).map(example),
  common: {
    version: ver,
    cat: Object.fromEntries(Object.values(cat).map(({ id, descripcion: description, requiere: requires }) => [id, { id, descripcion: description, requiere: requires }])),
    files: Object.fromEntries(Object.values(cat).map((p) => [p.id, Object.keys(filesOf(p))])),
    library: entries.map(({ type, name, text }) => ({ type, name, text })),
    news: changesBetween(LIB, "", ver).split("\n").filter(Boolean).slice(0, 40),
  },
};
fs.rmSync(tmp, { recursive: true, force: true });

// How tall each figure is, in units of its drawing: the parcel rests on top.
const TALL = { opus: 72, sonnet: 66, haiku: 60 };
const byModel = ["opus", "sonnet", "haiku"].map((m) => ({ m, title: m[0].toUpperCase() + m.slice(1), agents: entries.filter((c) => c.type === "Agents" && c.model === m) }));
const models = byModel.map(({ title, agents }) =>
  `<div class="model"><h3>${title}</h3><ul>${agents.map((a) => `<li>${figure(a)}<b>${escapeHtml(a.name)}</b><span>${escapeHtml(a.text)}</span></li>`).join("")}</ul></div>`).join("\n  ");
const lanes = byModel.map(({ m, title, agents }) =>
  `<div class="lane"><span class="paint">${title}</span>${agents.map((a) => `<div class="agent" data-name="${a.name}" data-model="${title}" data-tall="${TALL[m]}">${figure(a)}<span class="name">${a.name}</span></div>`).join("")}</div>`).join("");
const known = byModel.flatMap(({ agents }) => agents.map((a) => a.name));
const missing = JOBS.flatMap((j) => j.steps.map(([name]) => name)).find((name) => !known.includes(name));
if (missing) throw new Error(`web/crew.mjs gives work to ${missing}, which is not an agent`);
const commands = entries.filter((c) => c.type === "Commands").map((c) => `<div><dt>${escapeHtml(c.name)}</dt><dd>${escapeHtml(c.text)}</dd></div>`).join("");

// The modules are inlined, without import/export; "<" is escaped so no text can close the <script>.
const inline = (f) => read(LIB, "lib", f).replace(/^import .*\n/gm, "").replace(/^export /gm, "");
const script = [inline("requirements.mjs"), inline("tui.mjs"), `const DATA = ${JSON.stringify(data).replace(/</g, "\\u003c")};`, read(WEB, "page.js"), read(WEB, "crew-stage.js")].join("\n");
// Fail here, not in the browser, if joining the files leaves something broken or a duplicated name.
const syntaxCheck = spawnSync(process.execPath, ["--input-type=module", "--check"], { input: script, encoding: "utf8" });
if (syntaxCheck.status !== 0) throw new Error(`The page script does not compile:\n${syntaxCheck.stderr}`);
const font = (f) => `data:font/woff2;base64,${fs.readFileSync(path.join(WEB, "fonts", f)).toString("base64")}`;

const placeholders = { OVERPASS_MONO: font("overpass-mono.woff2"), OVERPASS: font("overpass.woff2"), CASES: String(cases), LANES: lanes, MODELS: models, COMMANDS: commands, VERSION: ver, SCRIPT: script };
const html = read(WEB, "template.html").replace(/__([A-Z_]+)__/g, (_, k) => {
  if (!(k in placeholders)) throw new Error(`Placeholder without data: ${k}`);
  return placeholders[k];
});
const output = path.join(WEB, "dist");
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, "index.html"), html);
console.log(`✓ web/dist/index.html (${Math.round(html.length / 1024)} KB, ${cases} cases)`);
