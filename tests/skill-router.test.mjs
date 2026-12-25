import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const route = (prompt) =>
  spawnSync("bash", [path.join(REPO, "hooks", "skill-router.sh")], { input: JSON.stringify({ prompt }), encoding: "utf8" }).stdout.trim();

const HITS = [
  ["refina el ticket ABC-12", "/refine", "planner"],
  ["refine the story", "/refine", "planner"],
  ["descompón la épica en tareas", "/decompose", "planner"],
  ["planifica el cambio del buscador", "skill plan", "planner"],
  ["please plan the feature", "skill plan", "planner"],
  ["implementa el cambio ABC-12", "skill implement", "implementer"],
  ["build the login component", "skill implement", "implementer"],
  ["audita la rama", "skill audit", "pr-reviewer"],
  ["prueba la pantalla de login", "skill qa", "pr-reviewer"],
  ["test the login screen", "skill qa", "pr-reviewer"],
  ["compara con el figma", "civitatis-ds", "visual"],
  ["implement the design", "civitatis-ds", "visual"],
  ["resume el hilo", "", "mechanic"],
  ["update the ticket", "", "mechanic"],
];
for (const [prompt, skill, agent] of HITS) {
  test(`skill-router routes "${prompt}" to ${agent}`, () => {
    const out = route(prompt);
    assert.ok(out.includes(skill) && out.includes(`agent ${agent}`), out || "no match");
  });
}

const MISSES = [
  "why is the latest deploy failing in production?",
  "explain this code, what does the change do?",
  "what does the unicode component render?",
  "remove the old ticket template",
  "review the design doc for the cache",
  "I'd like you to code review this change",
  "comprueba el proyecto",
];
for (const prompt of MISSES) test(`skill-router stays quiet with "${prompt}"`, () => assert.equal(route(prompt), ""));

test("every agent named by the router and by the herdr mods exists", () => {
  const agents = fs.readdirSync(path.join(REPO, "agents")).map((f) => f.replace(/\.md$/, ""));
  const router = fs.readFileSync(path.join(REPO, "hooks", "skill-router.sh"), "utf8");
  for (const row of router.split("\n").filter((l) => l.split("\t").length === 4)) assert.ok(agents.includes(row.split("\t")[2]), row);
  for (const mod of ["my-agents", "my-spaces"]) {
    const js = fs.readFileSync(path.join(REPO, "herdr-app", "mods", mod, "main.js"), "utf8");
    for (const [, body] of js.matchAll(/const (?:ROLES|SUBBOT) = \{([^}]*)\}/g))
      for (const [, name] of body.matchAll(/"?([\w-]+)"?:/g)) assert.ok(agents.includes(name), `${mod}: ${name}`);
  }
});
