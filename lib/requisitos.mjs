// No imports: used by the command, the TUI and the web page (in the browser).

/** Adds the packs required by the chosen ones (`requiere`), without duplicates. */
export function conRequisitos(ids, cat) {
  const res = new Set();
  const visitar = (id) => {
    if (res.has(id) || !cat[id]) return;
    res.add(id);
    cat[id].requiere.forEach(visitar);
  };
  ids.forEach(visitar);
  return [...res].sort();
}
