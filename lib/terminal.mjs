// Brings the TUI (lib/tui.mjs) to the console: alternate screen, keys and ANSI colors.
import readline from "node:readline";
import { createState, draw, handleKey } from "./tui.mjs";

const ANSI = { dim: "2", strong: "1", ok: "32", bad: "31", warning: "33", accent: "36", active: "7" };

export function toAnsi(lines, color = true) {
  const chunk = ([t, c]) => (ANSI[c] && (color || c === "active") ? `\x1b[${ANSI[c]}m${t}\x1b[0m` : t);
  return lines.map((l) => l.map(chunk).join("") + "\x1b[K").join("\r\n");
}

/** Key name as lib/tui.mjs expects it. */
export function keyName(str, key = {}) {
  if (key.ctrl) return key.name === "c" ? "ctrl+c" : "";
  if (key.name === "return" || key.name === "enter") return "enter";
  if (key.name === "escape") return "esc";
  if (key.name === "tab") return key.shift ? "shift+tab" : "tab";
  return key.name ?? str ?? "";
}

/**
 * Opens the TUI. `read()` returns the project data and `install(ids)` applies them and returns the report lines.
 * Resolves with "quit" or "update".
 */
export function open({ read, install, input = process.stdin, output = process.stdout }) {
  return new Promise((resolve, reject) => {
    let e = createState(read());
    const color = !process.env.NO_COLOR;
    const size = () => ({ cols: output.columns || 80, rows: output.rows || 24 });
    const redraw = () => output.write("\x1b[H" + toAnsi(draw(e, size().cols, size().rows), color) + "\x1b[J");
    // Also on `exit`: whatever happens, the console is left as it was.
    const restore = () => {
      input.setRawMode(false);
      output.write("\x1b[?25h\x1b[?1049l");
    };
    const close = () => {
      input.off("keypress", onPress);
      output.off("resize", redraw);
      process.off("SIGTERM", onSignal);
      process.off("exit", restore);
      input.pause();
      restore();
    };
    const onSignal = () => process.exit(143);
    function onPress(str, key) {
      try {
        const [fresh, action] = handleKey(e, keyName(str, key), size());
        e = fresh;
        if (action?.type === "install") {
          let result;
          try {
            result = install(action.ids);
          } catch (err) {
            result = [`✗ ${err.message}`];
          }
          e = { ...createState(read()), result };
        } else if (action) {
          close();
          resolve(action.type);
          return;
        }
        redraw();
      } catch (err) {
        close();
        reject(err);
      }
    }
    readline.emitKeypressEvents(input);
    input.setRawMode(true);
    input.resume();
    input.on("keypress", onPress);
    output.on("resize", redraw);
    process.on("SIGTERM", onSignal);
    process.on("exit", restore);
    output.write("\x1b[?1049h\x1b[?25l");
    try {
      redraw();
    } catch (err) {
      close();
      reject(err);
    }
  });
}
