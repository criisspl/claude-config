// TUI de claude-config: estado, teclas y dibujo. Sin Node ni terminal: la misma pantalla corre en la
// consola (lib/terminal.mjs) y en la página de presentación. Una línea es una lista de trozos [texto, estilo].
import { conRequisitos } from "./requisitos.mjs";

export const PESTANAS = ["Paquetes", "Estado", "Biblioteca", "Novedades"];

/**
 * datos: { proyecto, version, cat, lock, detectados, modificados, biblioteca: [{ tipo, nombre, texto }], novedades: [linea] }
 * Sin lock (proyecto nuevo) salen marcados los paquetes detectados.
 */
export function crearEstado(datos) {
  const marcados = (datos.lock?.paquetes ?? datos.detectados).filter((id) => datos.cat[id]);
  return { datos, pestana: 0, cursor: 0, marcados, confirmar: false, resultado: null };
}

const instalados = (e) => e.datos.lock?.paquetes ?? [];
const elegidos = (e) => conRequisitos(e.marcados, e.datos.cat);

/** Paquetes elegidos que exigen `id` (por eso no se puede desmarcar). */
const loPiden = (e, id) => elegidos(e).filter((x) => x !== id && conRequisitos([x], e.datos.cat).includes(id));

export function cambios(e) {
  const [antes, ahora] = [instalados(e), elegidos(e)];
  return { nuevos: ahora.filter((id) => !antes.includes(id)), fuera: antes.filter((id) => !ahora.includes(id)) };
}

/** Hay algo que aplicar: cambios de paquetes, proyecto sin iniciar o versión atrasada. */
export function pendiente(e) {
  const { nuevos, fuera } = cambios(e);
  return !e.datos.lock || nuevos.length > 0 || fuera.length > 0 || e.datos.lock.version !== e.datos.version;
}

/** Filas que quedan para el contenido, quitando cabecera, pestañas y pie. */
const altoDe = (filas) => Math.max(1, filas - 5);

/** Tope del cursor: en Paquetes, la última fila; en el resto, el desplazamiento que enseña el final. */
function tope(e, { cols, filas }) {
  if (e.pestana === 0) return Object.keys(e.datos.cat).length - 1;
  return Math.max(0, contenido(e, cols).length - altoDe(filas));
}

/** Aplica una tecla en una pantalla de `tam`. Devuelve [estado, accion]; accion: null, { tipo: "salir" | "actualizar" } o { tipo: "instalar", ids }. */
export function tecla(e, t, tam = { cols: 80, filas: 24 }) {
  if (t === "ctrl+c" || (t === "q" && !e.confirmar)) return [e, { tipo: "salir" }];
  if (e.resultado) return [{ ...e, resultado: null }, null];
  if (e.confirmar) {
    if (t === "enter" || t === "s") return [{ ...e, confirmar: false }, e.confirmar === "actualizar" ? { tipo: "actualizar" } : { tipo: "instalar", ids: elegidos(e) }];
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

/** Recorta una línea a `cols` columnas, con … si no cabe. */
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

/** Parte un texto en líneas de `ancho` columnas como mucho, sin cortar palabras que quepan. */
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
  const nota = piden.length ? `lo pide ${piden.join(", ")}` : e.datos.detectados.includes(id) && !marcado ? "detectado" : "";
  return [
    [i === e.cursor ? "› " : "  ", "acento"],
    [marcado ? "[✓] " : "[ ] ", estilo],
    [id.padEnd(20), i === e.cursor ? "fuerte" : estilo],
    ...(nota ? [[`${nota} · `, "aviso"]] : []),
    [e.datos.cat[id].descripcion, "suave"],
  ];
}

/** Contenido de las pestañas de solo lectura (todas menos Paquetes). `cols` solo afecta al ajuste de línea. */
function contenido(e, cols) {
  const d = e.datos;
  if (e.pestana === 1) {
    const dato = (k, v, c = "") => [[`${k.padEnd(14)}`, "suave"], [v, c]];
    if (!d.lock) return [dato("Proyecto", d.proyecto), dato("Librería", `v${d.version}`), [], [["Este proyecto todavía no usa claude-config.", "aviso"]], [["Elige sus paquetes en la pestaña 1 y pulsa enter.", ""]]];
    const sin = d.detectados.filter((id) => !d.lock.paquetes.includes(id));
    const atrasado = d.lock.version !== d.version;
    return [
      dato("Proyecto", d.proyecto),
      dato("Versión", `v${d.lock.version}${atrasado ? ` (la librería va por la v${d.version})` : " (al día con la librería)"}`, atrasado ? "aviso" : "ok"),
      dato("Paquetes", d.lock.paquetes.join(", ") || "ninguno"),
      dato("Sin instalar", sin.length ? `${sin.join(", ")} (detectados)` : "nada detectado", sin.length ? "aviso" : ""),
      [],
      [[d.modificados.length ? "Ficheros que has cambiado a mano (no se pisan):" : "No has cambiado a mano ningún fichero instalado.", ""]],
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

/** Ventana de `alto` filas que siempre deja a la vista el cursor. */
function ventana(filas, cursor, alto) {
  const desde = Math.max(0, Math.min(cursor - Math.floor(alto / 2), filas.length - alto));
  return filas.slice(desde, desde + alto);
}

/** Informe de una instalación: si no cabe, los avisos van antes que el resto. */
function informe(lineas, alto) {
  const esAviso = (l) => /^\s*[⚠✗]/.test(l);
  const hueco = Math.max(1, alto - 2);
  let vistas = lineas;
  if (lineas.length > hueco) {
    const orden = [...lineas.filter(esAviso), ...lineas.filter((l) => !esAviso(l))];
    vistas = [...orden.slice(0, hueco - 1), `… y ${orden.length - hueco + 1} líneas más`];
  }
  return [...vistas.map((l) => [[l, l.startsWith("✗") ? "mal" : esAviso(l) ? "aviso" : ""]]), [], [["Pulsa una tecla para seguir.", "suave"]]].slice(0, alto);
}

function cuerpo(e, cols, alto) {
  if (e.resultado) return informe(e.resultado, alto);
  if (e.confirmar === "actualizar") return [[["¿Actualizo sin aplicar los cambios que has marcado?", "fuerte"]], [], [["Se perderían. Vuelve y pulsa enter para aplicarlos antes.", "suave"]]];
  if (e.confirmar) {
    const { nuevos, fuera } = cambios(e);
    const { lock, version } = e.datos;
    return [
      [[lock ? "¿Aplico estos cambios?" : "¿Instalo claude-config en este proyecto?", "fuerte"]],
      [],
      ...(nuevos.length ? [[["  + ", "ok"], [nuevos.join(", "), "ok"]]] : []),
      ...(fuera.length ? [[["  - ", "mal"], [fuera.join(", "), "mal"]]] : []),
      ...(lock && lock.version !== version ? [[["  ↑ ", "aviso"], [`de la v${lock.version} a la v${version}`, "aviso"]]] : []),
      [],
      [["Lo que hayas cambiado a mano no se pisa ni se borra.", "suave"]],
    ];
  }
  if (e.pestana === 0) return ventana(Object.keys(e.datos.cat).map((id, i) => filaPaquete(e, id, i)), e.cursor, alto);
  const filas = contenido(e, cols);
  const desde = Math.max(0, Math.min(e.cursor, filas.length - alto));
  return filas.slice(desde, desde + alto);
}

function pie(e) {
  if (e.resultado) return "";
  if (e.confirmar) return `enter ${e.confirmar === "actualizar" ? "actualizar" : "aplicar"}   esc volver`;
  if (e.pestana !== 0) return "q salir   tab pestaña   ↑↓ mover   u actualizar";
  return `q salir   ${pendiente(e) ? "enter aplicar   " : ""}espacio marcar   tab pestaña   d detectados`;
}

/** Pantalla completa: exactamente `filas` líneas de `cols` columnas como mucho. */
export function pintar(e, cols, filas) {
  const { nuevos, fuera } = cambios(e);
  const total = nuevos.length + fuera.length;
  const pestanas = PESTANAS.flatMap((p, i) => [[` ${i + 1} ${p} `, i === e.pestana ? "activo" : "suave"], [" ", ""]]);
  const alto = altoDe(filas);
  const centro = cuerpo(e, cols, alto);
  const aviso = e.confirmar || e.resultado || !total ? [] : [[`${total} ${total === 1 ? "cambio" : "cambios"} sin aplicar   `, "aviso"]];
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
