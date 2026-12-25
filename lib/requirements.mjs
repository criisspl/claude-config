// No imports: used by the command, the TUI and the web page (in the browser).

/** Adds the packs required by the chosen ones (`requires`), without duplicates. */
export function withRequirements(ids, cat) {
  const res = new Set();
  const visit = (id) => {
    if (res.has(id) || !cat[id]) return;
    res.add(id);
    cat[id].requiere.forEach(visit);
  };
  ids.forEach(visit);
  return [...res].sort();
}
