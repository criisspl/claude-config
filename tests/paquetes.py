"""Validates the packs in packs/: pack.json, names, requirements, rules and unique skills."""
import json
import pathlib
import sys

repo = pathlib.Path(sys.argv[1])
packs = {p.parent.name: json.loads(p.read_text()) for p in sorted(repo.glob("packs/*/pack.json"))}
errores = []
skills = {d.name: "global" for d in repo.glob("skills/*/")}
for id, p in packs.items():
    if p.get("nombre") != id:
        errores.append(f"{id}: name differs from the folder")
    if not p.get("descripcion"):
        errores.append(f"{id}: descripcion is missing")
    if not p.get("detecta"):
        errores.append(f"{id}: no detection rules")
    for r in p.get("detecta", []):
        if not ("npm" in r or "fichero" in r):
            errores.append(f"{id}: unknown detection rule {r}")
    for req in p.get("requiere", []):
        if req not in packs:
            errores.append(f"{id}: requires {req}, which does not exist")
    for d in (repo / "packs" / id / "skills").glob("*/"):
        if d.name in skills:
            errores.append(f"skill {d.name} duplicated ({skills[d.name]} and {id})")
        skills[d.name] = id
for e in errores:
    print("  " + e)
sys.exit(1 if errores else 0)
