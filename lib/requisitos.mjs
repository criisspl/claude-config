// Sin imports: lo usan el comando, la TUI y la página web (en el navegador).

/** Añade los paquetes que exigen los elegidos (`requiere`), sin duplicar. */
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
