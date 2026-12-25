# Packs

A pack is what Claude needs to know about a technology: rules for the project's `CLAUDE.md` and skills, agents or commands that are copied into its `.claude/`.

## Use in a project

```bash
cd ~/projects/gestor-finanzas
claude-config               # interface: mark packs with space and apply with enter
claude-config init          # detects the tech stack and installs its packs
claude-config list          # catalog: ✓ installed · detected
claude-config add zod       # add
claude-config remove zod    # remove
claude-config status        # version, packs, files you changed, suggestions
claude-config check         # for CI: exits 1 if there are hand-edited files or the project is behind the library
claude-config update        # downloads the latest published version and updates the project
```

After `init`, `add`, `remove` or `update`, review the changes and commit them: `.claude/` and `CLAUDE.md` go in the repo so that the project works the same on any machine.

- **What it writes:** `.claude/skills|agents|commands/…`, a block between `<!-- claude-config:inicio -->` and `<!-- claude-config:fin -->` at the end of `CLAUDE.md` (what is outside is not touched; if there is no `CLAUDE.md`, it creates one with `templates/CLAUDE.proyecto.md`) and `.claude/claude-config.json` with the version, the packs and the fingerprint of each file.
- **Formatter:** if the project has `.prettierignore` or `.oxfmtrc.json`, `.claude/` is added to it (under `ignorePatterns`, in the oxfmt one) so that the formatter does not rewrite what was installed (the code examples in the skills don't follow each project's style).
- **If you change an installed file:** `update` does not overwrite it; it leaves the new version next to it as `<file>.nuevo` so you can compare. `remove` doesn't delete it either.
- **Versions:** `update` puts your copy of claude-config on the latest published `vX.Y.Z` tag. To pin a project to a version, don't run `update` in it.

## Create a pack

```
packs/<id>/
├── pack.json
├── claude.md                 # rules added to CLAUDE.md (3–6 bullets)
├── skills/<name>/SKILL.md    # optional
├── agents/<name>.md          # optional
└── commands/<name>.md        # optional
```

`pack.json`:

```json
{
  "nombre": "spring-boot",
  "descripcion": "Spring Boot 3: …",
  "detecta": [{ "fichero": "pom.xml", "contiene": "spring-boot" }, { "fichero": "build.gradle", "contiene": "org.springframework.boot" }],
  "requiere": ["java"]
}
```

`detecta` rules (one match is enough):

| Rule | Matches if… | Examples |
| --- | --- | --- |
| `{ "npm": "<package>" }` | it is in `dependencies`, `devDependencies`, `peerDependencies` or `optionalDependencies` of `package.json` | `next`, `@supabase/supabase-js` |
| `{ "fichero": "<path>" }` | that file or folder exists | `go.mod`, `pyproject.toml`, `composer.json`, `supabase/migrations` |
| `{ "fichero": "<path>", "contiene": "<regex>" }` | the file exists and its content matches the expression | `pom.xml` + `spring-boot`, `pyproject.toml` + `django` |

`requiere` also installs other packs (e.g. `nextjs` → `react`).

Rules for CI to pass:

- `nombre` equal to the folder; the skill is named after its folder and does not reuse the name of any other (from a pack or global).
- The skill's `description` in English, saying when to use it; the body in English, short, with official sources at the end.
- In `claude.md`, only what Claude would get wrong without that line.
- When publishing: bump `VERSION` (minor if you add a pack) and add its section in `CHANGELOG.md`.
