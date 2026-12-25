// claude-config TUI: state, keys and drawing. No Node or terminal: the same screen runs in the
// console (lib/terminal.mjs) and on the presentation page. A line is a list of [text, style] chunks.
import { conRequisitos } from "./requisitos.mjs";

export const PESTANAS = ["Packs", "Status", "Library", "What's new"];

/**
 * datos: { proyecto, version, cat, lock, detectados, modificados, biblioteca: [{ tipo, nombre, texto }], novedades: [line] }
 * With no lock (new project) the detected packs start checked.
 */
export function crearEstado(datos) {
  const marcados = (datos.lock?.paquetes ?? datos.detectados).filter((id) => datos.cat[id]);
  return { datos, pestana: 0, cursor: 0, marcados, confirmar: false, resultado: null };
}

const instalados = (e) => e.datos.lock?.paquetes ?? [];
const elegidos = (e) => conRequisitos(e.marcados, e.datos.cat);

/** Chosen packs that require `id` (which is why it can't be unchecked). */
const loPiden = (e, id) => elegidos(e).filter((x) => x !== id && conRequisitos([x], e.datos.cat).includes(id));

export function cambios(e) {
  const [antes, ahora] = [instalados(e), elegidos(e)];
  return { nuevos: ahora.filter((id) => !antes.includes(id)), fuera: antes.filter((id) => !ahora.includes(id)) };
}

/** There is something to apply: pack changes, project not set up or outdated version. */
export function pendiente(e) {
  const { nuevos, fuera } = cambios(e);
  return !e.datos.lock || nuevos.length > 0 || fuera.length > 0 || e.datos.lock.version !== e.datos.version;
}

/** Rows left for the content, minus header, tabs and footer. */
const altoDe = (filas) => Math.max(1, filas - 5);

/** Cursor limit: in Packs, the last row; elsewhere, the scroll offset that shows the end. */
function tope(e, { cols, filas }) {
  if (e.pestana === 0) return Object.keys(e.datos.cat).length - 1;
  return Math.max(0, contenido(e, cols).length - altoDe(filas));
}

/** Applies a key on a screen of size `tam`. Returns [state, action]; action: null, { tipo: "salir" | "actualizar" } or { tipo: "instalar", ids }. */
export function tecla(e, t, tam = { cols: 80, filas: 24 }) {
  if (t === "ctrl+c" || (t === "q" && !e.confirmar)) return [e, { tipo: "salir" }];
  if (e.resultado) return [{ ...e, resultado: null }, null];
  if (e.confirmar) {
    if (t === "enter" || t === "y" || t === "s") return [{ ...e, confirmar: false }, e.confirmar === "actualizar" ? { tipo: "actualizar" } : { tipo: "instalar", ids: elegidos(e) }];
    if (t === "esc" || t === "n" || t === "q") return [{ ...e, confirmar: false }, null];
    return [e, null];
  }
  const ir = (n) => [{ ...e, pestana: (n + PESTANAS.length) % PESTANAS.length, cursor: 0 }, null];
  const mover = (n) => [{ ...e, cursor: Math.max(0, Math.min(tope(e, tam), e.cursor + n)) }, null];
  if (t === "tab" || t === "right") return ir(e.pestana + 1);
  if (t === "shift+tab" || t === "left") return ir(e.pestana - 1);
  if (/^[1-4]$/.test(t)) return ir(Number(t) - 1);
  if (t === "up" || t === "k") return mover(-1);
  if (t === "down" || t === "j") return mover(1);
  if (t === "pageup") return mover(-10);
  if (t === "pagedown") return mover(10);
  if (t === "u") {
    const { nuevos, fuera } = cambios(e);
    return e.datos.lock && nuevos.length + fuera.length ? [{ ...e, confirmar: "actualizar" }, null] : [e, { tipo: "actualizar" }];
  }
  if (e.pestana !== 0) return [e, null];
  if (t === "space") {
    const id = Object.keys(e.datos.cat)[e.cursor];
    if (!elegidos(e).includes(id)) return [{ ...e, marcados: [...e.marcados, id] }, null];
    if (loPiden(e, id).length) return [e, null];
    return [{ ...e, marcados: e.marcados.filter((x) => x !== id) }, null];
  }
  if (t === "d") return [{ ...e, marcados: [...new Set([...e.marcados, ...e.datos.detectados])] }, null];
  if (t === "enter" && pendiente(e)) return [{ ...e, confirmar: "instalar" }, null];
  return [e, null];
}

const largo = (linea) => linea.reduce((n, [t]) => n + [...t].length, 0);

/** Trims a line to `cols` columns, with … if it doesn't fit. */
function recortar(linea, cols) {
  if (largo(linea) <= cols) return linea;
  const res = [];
  let quedan = cols - 1;
  for (const [t, c] of linea) {
    const letras = [...t];
    if (letras.length >= quedan) {
      res.push([letras.slice(0, quedan).join("") + "…", c]);
      break;
    }
    res.push([t, c]);
    quedan -= letras.length;
  }
  return res;
}

/** Splits text into lines of at most `ancho` columns, without breaking words that fit. */
function partir(texto, ancho) {
  const res = [""];
  for (const palabra of texto.split(/\s+/).filter(Boolean)) {
    const ultima = res[res.length - 1];
    if (ultima && [...ultima].length + 1 + [...palabra].length > ancho) res.push(palabra);
    else res[res.length - 1] = ultima ? `${ultima} ${palabra}` : palabra;
  }
  return res;
}

function filaPaquete(e, id, i) {
  const marcado = elegidos(e).includes(id);
  const { nuevos, fuera } = cambios(e);
  const estilo = nuevos.includes(id) ? "ok" : fuera.includes(id) ? "mal" : marcado ? "" : "suave";
  const piden = marcado ? loPiden(e, id) : [];
  const nota = piden.length ? `required by ${piden.join(", ")}` : e.datos.detectados.includes(id) && !marcado ? "detected" : "";
  return [
    [i === e.cursor ? "› " : "  ", "acento"],
    [marcado ? "[✓] " : "[ ] ", estilo],
    [id.padEnd(20), i === e.cursor ? "fuerte" : estilo],
    ...(nota ? [[`${nota} · `, "aviso"]] : []),
    [e.datos.cat[id].descripcion, "suave"],
  ];
}

/** Content of the read-only tabs (all but Packs). `cols` only affects line wrapping. */
function contenido(e, cols) {
  const d = e.datos;
  if (e.pestana === 1) {
    const dato = (k, v, c = "") => [[`${k.padEnd(14)}`, "suave"], [v, c]];
    if (!d.lock) return [dato("Project", d.proyecto), dato("Library", `v${d.version}`), [], [["This project doesn't use claude-config yet.", "aviso"]], [["Pick its packs in tab 1 and press enter.", ""]]];
    const sin = d.detectados.filter((id) => !d.lock.paquetes.includes(id));
    const atrasado = d.lock.version !== d.version;
    return [
      dato("Project", d.proyecto),
      dato("Version", `v${d.lock.version}${atrasado ? ` (the library is at v${d.version})` : " (up to date with the library)"}`, atrasado ? "aviso" : "ok"),
      dato("Packs", d.lock.paquetes.join(", ") || "none"),
      dato("Not installed", sin.length ? `${sin.join(", ")} (detected)` : "nothing detected", sin.length ? "aviso" : ""),
      [],
      [[d.modificados.length ? "Files you changed by hand (not overwritten):" : "You haven't changed any installed file by hand.", ""]],
      ...d.modificados.map((f) => [["  " + f, "aviso"]]),
    ];
  }
  if (e.pestana === 2) {
    return d.biblioteca.flatMap(({ tipo, nombre, texto }, i, todo) => {
      const lineas = partir(texto, Math.max(20, cols - 24));
      const filas = lineas.map((l, k) => [[k ? "".padEnd(22) : `  ${nombre}`.padEnd(22), "fuerte"], [l, "suave"]]);
      const cabecera = tipo === todo[i - 1]?.tipo ? [] : [...(i ? [[]] : []), [[tipo, "acento"]]];
      return [...cabecera, ...filas];
    });
  }
  return d.novedades.flatMap((l) => {
    if (l.startsWith("## ")) return [[[`v${l.slice(3)}`, "acento"]]];
    const vineta = l.startsWith("- ");
    return partir(vineta ? l.slice(2) : l, Math.max(20, cols - 4)).map((x, k) => [[vineta ? (k ? "  " : "· ") : "", "acento"], [x.replace(/`/g, ""), ""]]);
  });
}

/** Window of `alto` rows that always keeps the cursor in view. */
function ventana(filas, cursor, alto) {
  const desde = Math.max(0, Math.min(cursor - Math.floor(alto / 2), filas.length - alto));
  return filas.slice(desde, desde + alto);
}

/** Installation report: if it doesn't fit, warnings go before the rest. */
function informe(lineas, alto) {
  const esAviso = (l) => /^\s*[⚠✗]/.test(l);
  const hueco = Math.max(1, alto - 2);
  let vistas = lineas;
  if (lineas.length > hueco) {
    const orden = [...lineas.filter(esAviso), ...lineas.filter((l) => !esAviso(l))];
    vistas = [...orden.slice(0, hueco - 1), `… and ${orden.length - hueco + 1} more lines`];
  }
  return [...vistas.map((l) => [[l, l.startsWith("✗") ? "mal" : esAviso(l) ? "aviso" : ""]]), [], [["Press any key to continue.", "suave"]]].slice(0, alto);
}

function cuerpo(e, cols, alto) {
  if (e.resultado) return informe(e.resultado, alto);
  if (e.confirmar === "actualizar") return [[["Update without applying the changes you checked?", "fuerte"]], [], [["They would be lost. Go back and press enter to apply them first.", "suave"]]];
  if (e.confirmar) {
    const { nuevos, fuera } = cambios(e);
    const { lock, version } = e.datos;
    return [
      [[lock ? "Apply these changes?" : "Install claude-config in this project?", "fuerte"]],
      [],
      ...(nuevos.length ? [[["  + ", "ok"], [nuevos.join(", "), "ok"]]] : []),
      ...(fuera.length ? [[["  - ", "mal"], [fuera.join(", "), "mal"]]] : []),
      ...(lock && lock.version !== version ? [[["  ↑ ", "aviso"], [`from v${lock.version} to v${version}`, "aviso"]]] : []),
      [],
      [["What you changed by hand is neither overwritten nor deleted.", "suave"]],
    ];
  }
  if (e.pestana === 0) return ventana(Object.keys(e.datos.cat).map((id, i) => filaPaquete(e, id, i)), e.cursor, alto);
  const filas = contenido(e, cols);
  const desde = Math.max(0, Math.min(e.cursor, filas.length - alto));
  return filas.slice(desde, desde + alto);
}

function pie(e) {
  if (e.resultado) return "";
  if (e.confirmar) return `enter ${e.confirmar === "actualizar" ? "update" : "apply"}   esc back`;
  if (e.pestana !== 0) return "q quit   tab switch   ↑↓ move   u update";
  return `q quit   ${pendiente(e) ? "enter apply   " : ""}space check   tab switch   d detected`;
}

/** Full screen: exactly `filas` lines of at most `cols` columns. */
export function pintar(e, cols, filas) {
  const { nuevos, fuera } = cambios(e);
  const total = nuevos.length + fuera.length;
  const pestanas = PESTANAS.flatMap((p, i) => [[` ${i + 1} ${p} `, i === e.pestana ? "activo" : "suave"], [" ", ""]]);
  const alto = altoDe(filas);
  const centro = cuerpo(e, cols, alto);
  const aviso = e.confirmar || e.resultado || !total ? [] : [[`${total} unapplied ${total === 1 ? "change" : "changes"}   `, "aviso"]];
  return [
    [["claude-config ", "fuerte"], [`v${e.datos.version}  `, "suave"], [e.datos.proyecto, "suave"]],
    pestanas,
    [],
    ...centro,
    ...Array.from({ length: Math.max(0, alto - centro.length) }, () => []),
    [],
    [...aviso, [pie(e), "suave"]],
  ]
    .slice(0, filas)
    .map((l) => recortar(l, cols));
}
