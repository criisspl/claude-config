// Pack and hook lint: returns the list of errors (empty if all is well).
import fs from "node:fs";
import path from "node:path";

const TOOLS = ["python3", "node", "npx", "rtk", "codegraph", "docker"];
const read = (f) => fs.readFileSync(f, "utf8");
const subdirs = (d) => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name) : []);

function mds(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const f = path.join(dir, e.name);
    return e.isDirectory() ? mds(f) : f.endsWith(".md") ? [f] : [];
  });
}

export function lint(repo) {
  const errors = [];
  const globalFiles = new Set(subdirs(path.join(repo, "skills")));
  const packs = subdirs(path.join(repo, "packs"));
  const skillsOf = (id) => new Set(subdirs(path.join(repo, "packs", id, "skills")));

  for (const id of packs) {
    const dir = path.join(repo, "packs", id);
    const requires = JSON.parse(read(path.join(dir, "pack.json"))).requiere ?? [];
    // shortcut: only direct requirements, not transitive ones; extend it if a pack mentions skills from a requirement of a requirement.
    const available = new Set([...globalFiles, ...skillsOf(id), ...requires.flatMap((r) => [...skillsOf(r)])]);

    for (const f of mds(dir)) {
      const rel = path.relative(repo, f);
      const text = read(f);
      for (const m of text.matchAll(/`\/([a-z][a-z0-9-]+)`|[Ss]kill `([a-z][a-z0-9-]+)`/g)) {
        const name = m[1] ?? m[2];
        if (!available.has(name)) errors.push(`${rel}: mentions the skill ${name}, which is not installed with the pack`);
      }
      for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
        const target = m[1].split("#")[0];
        if (!target || /^[a-z]+:/i.test(target)) continue;
        const abs = path.resolve(path.dirname(f), target);
        if (!abs.startsWith(dir + path.sep) || !fs.existsSync(abs)) errors.push(`${rel}: link ${m[1]} is broken or outside the pack`);
      }
    }
  }

  const hooks = path.join(repo, "hooks");
  for (const name of fs.existsSync(hooks) ? fs.readdirSync(hooks).filter((n) => n.endsWith(".sh")) : []) {
    const text = read(path.join(hooks, name));
    const code = text.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
    for (const h of TOOLS) {
      const uses = new RegExp(`(^|[;&|(\`]|\\$\\(|\\bexec)\\s*${h}\\s`, "m").test(code);
      if (uses && !text.includes(`command -v ${h}`)) errors.push(`hooks/${name}: uses ${h} without checking \`command -v ${h}\``);
    }
  }
  return errors;
}
