// Brings the TUI (lib/tui.mjs) to the console: alternate screen, keys and ANSI colors.
import readline from "node:readline";
import { crearEstado, pintar, tecla } from "./tui.mjs";

const ANSI = { suave: "2", fuerte: "1", ok: "32", mal: "31", aviso: "33", acento: "36", activo: "7" };

export function aAnsi(lineas, color = true) {
  const trozo = ([t, c]) => (ANSI[c] && (color || c === "activo") ? `\x1b[${ANSI[c]}m${t}\x1b[0m` : t);
  return lineas.map((l) => l.map(trozo).join("") + "\x1b[K").join("\r\n");
}

/** Key name as lib/tui.mjs expects it. */
export function nombreTecla(str, key = {}) {
  if (key.ctrl) return key.name === "c" ? "ctrl+c" : "";
  if (key.name === "return" || key.name === "enter") return "enter";
  if (key.name === "escape") return "esc";
  if (key.name === "tab") return key.shift ? "shift+tab" : "tab";
  return key.name ?? str ?? "";
}

/**
 * Opens the TUI. `leer()` returns the project data and `instalar(ids)` applies them and returns the report lines.
 * Resolves with "salir" or "actualizar".
 */
export function abrir({ leer, instalar, entrada = process.stdin, salida = process.stdout }) {
  return new Promise((resolver, rechazar) => {
    let e = crearEstado(leer());
    const color = !process.env.NO_COLOR;
    const tam = () => ({ cols: salida.columns || 80, filas: salida.rows || 24 });
    const dibujar = () => salida.write("\x1b[H" + aAnsi(pintar(e, tam().cols, tam().filas), color) + "\x1b[J");
    // Also on `exit`: whatever happens, the console is left as it was.
    const restaurar = () => {
      entrada.setRawMode(false);
      salida.write("\x1b[?25h\x1b[?1049l");
    };
    const cerrar = () => {
      entrada.off("keypress", alPulsar);
      salida.off("resize", dibujar);
      process.off("SIGTERM", porSenal);
      process.off("exit", restaurar);
      entrada.pause();
      restaurar();
    };
    const porSenal = () => process.exit(143);
    function alPulsar(str, key) {
      try {
        const [nuevo, accion] = tecla(e, nombreTecla(str, key), tam());
        e = nuevo;
        if (accion?.tipo === "instalar") {
          let resultado;
          try {
            resultado = instalar(accion.ids);
          } catch (err) {
            resultado = [`✗ ${err.message}`];
          }
          e = { ...crearEstado(leer()), resultado };
        } else if (accion) {
          cerrar();
          resolver(accion.tipo);
          return;
        }
        dibujar();
      } catch (err) {
        cerrar();
        rechazar(err);
      }
    }
    readline.emitKeypressEvents(entrada);
    entrada.setRawMode(true);
    entrada.resume();
    entrada.on("keypress", alPulsar);
    salida.on("resize", dibujar);
    process.on("SIGTERM", porSenal);
    process.on("exit", restaurar);
    salida.write("\x1b[?1049h\x1b[?25l");
    try {
      dibujar();
    } catch (err) {
      cerrar();
      rechazar(err);
    }
  });
}
