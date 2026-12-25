// Lo interactivo de la página. construir.mjs le antepone lib/requisitos.mjs, lib/tui.mjs y la constante DATOS.
const $ = (id) => document.getElementById(id);
const boton = (texto, alPulsar) => {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = texto;
  b.addEventListener("click", () => alPulsar(b));
  return b;
};
const marcar = (grupo, b) => [...grupo.children].forEach((x) => x.setAttribute("aria-pressed", String(x === b)));

// Barrera
function probar({ texto, hook, bloquea, mensaje }, b) {
  marcar($("comandos"), b);
  const paso = $("paso");
  paso.className = "paso";
  void paso.offsetWidth; // reinicia la animación al repetir
  paso.className = `paso ${bloquea ? "frenado" : "pasa"}`;
  $("coche").textContent = texto;
  const titulo = document.createElement("b");
  titulo.textContent = bloquea ? "Bloqueado" : "Pasa";
  $("respuesta").replaceChildren(titulo, bloquea ? `${hook}: ${mensaje}` : `${hook} no dice nada y Claude sigue.`);
}
$("comandos").append(...DATOS.pruebas.map((p) => boton(p.texto, (b) => probar(p, b))));
probar(DATOS.pruebas[0], $("comandos").firstChild);

// Interfaz: la misma lib/tui.mjs que corre en la consola
const FILAS = 21;
const terminal = $("terminal");
let estado;
let columnas = 80;

function abrirProyecto(p, b) {
  marcar($("proyectos"), b);
  estado = crearEstado({ ...DATOS.comun, proyecto: `~/projects/${p.nombre}`, detectados: p.detectados, lock: null, modificados: [] });
  dibujar();
}

function dibujar() {
  terminal.replaceChildren(
    ...pintar(estado, columnas, FILAS).map((linea, fila) => {
      const div = document.createElement("div");
      div.dataset.fila = fila;
      for (const [texto, estilo] of linea.length ? linea : [[" ", ""]]) {
        const span = document.createElement("span");
        span.className = estilo;
        // Los símbolos que no trae la fuente van en una celda de 1ch para que no se descuadre la rejilla
        for (const parte of texto.split(/([✓›↑↓⚠✗…])/)) {
          if (!parte) continue;
          if (parte.length === 1 && "✓›↑↓⚠✗…".includes(parte)) span.append(Object.assign(document.createElement("i"), { textContent: parte }));
          else span.append(parte);
        }
        div.append(span);
      }
      return div;
    }),
  );
}

function pulsar(t) {
  const [nuevo, accion] = tecla(estado, t, { cols: columnas, filas: FILAS });
  estado = nuevo;
  if (accion?.tipo === "instalar") {
    const { version, cat, ficheros } = DATOS.comun;
    const antes = estado.datos.lock?.paquetes ?? [];
    const resultado = [
      `✓ claude-config v${version} · paquetes: ${accion.ids.join(", ") || "ninguno"}`,
      ...accion.ids.filter((id) => !antes.includes(id)).flatMap((id) => ficheros[id]).map((f) => `  + ${f}`),
      ...antes.filter((id) => !accion.ids.includes(id)).flatMap((id) => ficheros[id]).map((f) => `  - ${f}`),
      "  CLAUDE.md actualizado.",
      "",
      "Es una demo: no se ha escrito nada.",
    ];
    estado = { ...crearEstado({ ...estado.datos, cat, lock: { version, paquetes: accion.ids } }), resultado };
  } else if (accion) {
    const texto = accion.tipo === "salir" ? "Aquí se cerraría la interfaz." : "Aquí se bajaría la última versión publicada.";
    estado = { ...estado, resultado: [texto] };
  }
  dibujar();
  anunciar();
}

/** Para lectores de pantalla: solo lo que ha cambiado, no las 21 filas. */
function anunciar() {
  const { datos, pestana, cursor, confirmar, resultado } = estado;
  const id = Object.keys(datos.cat)[cursor];
  const marcado = conRequisitos(estado.marcados, datos.cat).includes(id);
  $("anuncio").textContent = resultado ? resultado.join(". ") : confirmar ? "¿Confirmas? Enter para aceptar, escape para volver" : pestana === 0 ? `${id}, ${marcado ? "marcado" : "sin marcar"}` : `Pestaña ${PESTANAS[pestana]}`;
}

const TECLAS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", " ": "space", Enter: "enter", Escape: "esc", PageUp: "pageup", PageDown: "pagedown" };
terminal.addEventListener("keydown", (ev) => {
  // Tab se queda para moverse por la página
  if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.key === "Tab") return;
  const t = TECLAS[ev.key] ?? (/^[a-z1-4]$/.test(ev.key) ? ev.key : null);
  if (!t) return;
  ev.preventDefault();
  pulsar(t);
});
terminal.addEventListener("click", (ev) => {
  const fila = ev.target.closest("[data-fila]");
  if (!fila) return;
  const pestana = PESTANAS.findIndex((p) => ev.target.closest("span")?.textContent.includes(p));
  if (fila.dataset.fila === "1" && pestana !== -1) return pulsar(String(pestana + 1));
  if (estado.resultado) return pulsar("enter");
  const id = estado.confirmar || estado.pestana !== 0 ? null : fila.textContent.match(/\[[ ✓]\] (\S+)/)?.[1];
  if (!id) return;
  estado = { ...estado, cursor: Object.keys(DATOS.comun.cat).indexOf(id) };
  pulsar("space");
});
$("teclas").append(...[["↑", "up", "Subir"], ["↓", "down", "Bajar"], ["Espacio", "space"], ["Enter", "enter"], ["Esc", "esc"], ["Pestaña", "right", "Siguiente pestaña"]].map(([texto, t, nombre]) => {
  const b = boton(texto, () => pulsar(t));
  if (nombre) b.setAttribute("aria-label", nombre);
  return b;
}));
$("proyectos").append(...DATOS.ejemplos.map((p) => boton(p.nombre, (b) => abrirProyecto(p, b))));

function medir() {
  const regla = Object.assign(document.createElement("span"), { textContent: "0".repeat(50) });
  terminal.append(regla);
  const ancho = regla.getBoundingClientRect().width / 50;
  regla.remove();
  const { paddingLeft, paddingRight } = getComputedStyle(terminal);
  columnas = Math.max(30, Math.floor((terminal.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)) / ancho));
  if (estado) dibujar();
}
abrirProyecto(DATOS.ejemplos[0], $("proyectos").firstChild);
const observador = new ResizeObserver(medir);
observador.observe(terminal.parentElement);
document.fonts?.ready.then(medir);

// Copiar
for (const b of document.querySelectorAll(".codigo button")) {
  b.addEventListener("click", async () => {
    const pre = b.previousElementSibling;
    try {
      await navigator.clipboard.writeText(pre.textContent);
      b.textContent = "Copiado";
    } catch {
      getSelection().selectAllChildren(pre);
      b.textContent = "Seleccionado: cópialo tú";
    }
    setTimeout(() => (b.textContent = "Copiar"), 2500);
  });
}
