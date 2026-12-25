#!/usr/bin/env bash
# PostToolUse: saves the last SQL query (DB MCP or mysql/psql/sqlite3 via Bash) for the herdr-app my-db mod.
# Also saves the terminal (HC_TERMINAL_ID) so the panel only shows in its tab. Writes ~/.config/herdr-app/data/db-ultima.json. Never blocks (exit 0).
command -v python3 >/dev/null 2>&1 || exit 0
exec python3 -c '
import json, os, re, sys, time
try:
    d = json.load(sys.stdin)
    tool, ti = d.get("tool_name", ""), d.get("tool_input") or {}
    if tool == "Bash":
        cmd = ti.get("command", "")
        if not re.search(r"(?:^|[;&|(]\s*|\n\s*)(?:\w+=\S+\s+)*(?:\S*/)?(?:mysql|psql|sqlite3)\s", cmd): sys.exit(0)
        q = cmd
    elif tool.startswith("mcp__") and re.search(r"mysql|postgres|sql|db", tool, re.I):
        if re.search(r"list_tables|describe|connect", tool): q = tool.split("__")[-1] + " " + json.dumps(ti, ensure_ascii=False)
        else: q = ti.get("query") or ti.get("sql") or json.dumps(ti, ensure_ascii=False)
    else: sys.exit(0)
    out = os.path.expanduser("~/.config/herdr-app/data")
    os.makedirs(out, exist_ok=True)
    tmp = os.path.join(out, "db-ultima.json.tmp")
    json.dump({"ts": int(time.time()), "tool": tool, "query": q, "terminal": os.environ.get("HC_TERMINAL_ID"), "response": d.get("tool_response")}, open(tmp, "w"), ensure_ascii=False)
    os.replace(tmp, os.path.join(out, "db-ultima.json"))
except Exception:
    pass
'
