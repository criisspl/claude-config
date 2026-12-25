"""Validates the packs in packs/: pack.json, names, requirements, rules and unique skills."""
import json
import pathlib
import sys

repo = pathlib.Path(sys.argv[1])
packs = {p.parent.name: json.loads(p.read_text()) for p in sorted(repo.glob("packs/*/pack.json"))}
errors = []
skills = {d.name: "global" for d in repo.glob("skills/*/")}
for id, p in packs.items():
    if p.get("nombre") != id:
        errors.append(f"{id}: name differs from the folder")
    if not p.get("descripcion"):
        errors.append(f"{id}: descripcion is missing")
    if not p.get("detecta"):
        errors.append(f"{id}: no detection rules")
    for r in p.get("detecta", []):
        if not ("npm" in r or "fichero" in r):
            errors.append(f"{id}: unknown detection rule {r}")
    for req in p.get("requiere", []):
        if req not in packs:
            errors.append(f"{id}: requires {req}, which does not exist")
    for d in (repo / "packs" / id / "skills").glob("*/"):
        if d.name in skills:
            errors.append(f"skill {d.name} duplicated ({skills[d.name]} and {id})")
        skills[d.name] = id
for e in errors:
    print("  " + e)
sys.exit(1 if errors else 0)
