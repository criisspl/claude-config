// The interactive part of the page. build.mjs prepends lib/requirements.mjs, lib/tui.mjs and the DATA constant.
const $ = (id) => document.getElementById(id);
const button = (text, onPress) => {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = text;
  b.addEventListener("click", () => onPress(b));
  return b;
};
const markPressed = (group, b) => [...group.children].forEach((x) => x.setAttribute("aria-pressed", String(x === b)));

// Barrier
function tryOut({ text, hook, blocks, message }, b) {
  markPressed($("commands"), b);
  const step = $("crossing");
  step.className = "crossing";
  void step.offsetWidth; // restarts the animation when repeated
  step.className = `crossing ${blocks ? "stopped" : "passes"}`;
  $("car").textContent = text;
  const title = document.createElement("b");
  title.textContent = blocks ? "Blocked" : "Allowed";
  $("answer").replaceChildren(title, blocks ? `${hook}: ${message}` : `${hook} says nothing and Claude carries on.`);
}
$("commands").append(...DATA.checks.map((p) => button(p.text, (b) => tryOut(p, b))));
tryOut(DATA.checks[0], $("commands").firstChild);

// Interface: the same lib/tui.mjs that runs in the console
const ROWS = 21;
const terminal = $("terminal");
let state;
let columns = 80;

function openProject(p, b) {
  markPressed($("projects"), b);
  state = createState({ ...DATA.common, project: `~/projects/${p.name}`, detected: p.detected, lock: null, modified: [] });
  redraw();
}

function redraw() {
  terminal.replaceChildren(
    ...draw(state, columns, ROWS).map((line, row) => {
      const div = document.createElement("div");
      div.dataset.row = row;
      for (const [text, style] of line.length ? line : [[" ", ""]]) {
        const span = document.createElement("span");
        span.className = style;
        // Symbols the font lacks go in a 1ch cell so the grid stays aligned
        for (const piece of text.split(/([✓›↑↓⚠✗…])/)) {
          if (!piece) continue;
          if (piece.length === 1 && "✓›↑↓⚠✗…".includes(piece)) span.append(Object.assign(document.createElement("i"), { textContent: piece }));
          else span.append(piece);
        }
        div.append(span);
      }
      return div;
    }),
  );
}

function press(t) {
  const [fresh, action] = handleKey(state, t, { cols: columns, rows: ROWS });
  state = fresh;
  if (action?.type === "install") {
    const { version, cat, files } = DATA.common;
    const before = state.data.lock?.paquetes ?? [];
    const result = [
      `✓ claude-config v${version} · packs: ${action.ids.join(", ") || "none"}`,
      ...action.ids.filter((id) => !before.includes(id)).flatMap((id) => files[id]).map((f) => `  + ${f}`),
      ...before.filter((id) => !action.ids.includes(id)).flatMap((id) => files[id]).map((f) => `  - ${f}`),
      "  CLAUDE.md updated.",
      "",
      "This is a demo: nothing was written.",
    ];
    state = { ...createState({ ...state.data, cat, lock: { version, paquetes: action.ids } }), result };
  } else if (action) {
    const text = action.type === "quit" ? "The interface would close here." : "The latest published version would be downloaded here.";
    state = { ...state, result: [text] };
  }
  redraw();
  announce();
}

/** For screen readers: only what changed, not all 21 rows. */
function announce() {
  const { data, tab, cursor, confirm, result } = state;
  const id = Object.keys(data.cat)[cursor];
  const checked = withRequirements(state.selected, data.cat).includes(id);
  $("announcement").textContent = result ? result.join(". ") : confirm ? "Confirm? Enter to accept, escape to go back" : tab === 0 ? `${id}, ${checked ? "checked" : "not checked"}` : `Tab ${TABS[tab]}`;
}

const KEYS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", " ": "space", Enter: "enter", Escape: "esc", PageUp: "pageup", PageDown: "pagedown" };
terminal.addEventListener("keydown", (ev) => {
  // Tab is left for moving around the page
  if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.key === "Tab") return;
  const t = KEYS[ev.key] ?? (/^[a-z1-4]$/.test(ev.key) ? ev.key : null);
  if (!t) return;
  ev.preventDefault();
  press(t);
});
terminal.addEventListener("click", (ev) => {
  const row = ev.target.closest("[data-fila]");
  if (!row) return;
  const tab = TABS.findIndex((p) => ev.target.closest("span")?.textContent.includes(p));
  if (row.dataset.row === "1" && tab !== -1) return press(String(tab + 1));
  if (state.result) return press("enter");
  const id = state.confirm || state.tab !== 0 ? null : row.textContent.match(/\[[ ✓]\] (\S+)/)?.[1];
  if (!id) return;
  state = { ...state, cursor: Object.keys(DATA.common.cat).indexOf(id) };
  press("space");
});
$("keys").append(...[["↑", "up", "Up"], ["↓", "down", "Down"], ["Space", "space"], ["Enter", "enter"], ["Esc", "esc"], ["Tab", "right", "Next tab"]].map(([text, t, name]) => {
  const b = button(text, () => press(t));
  if (name) b.setAttribute("aria-label", name);
  return b;
}));
$("projects").append(...DATA.examples.map((p) => button(p.name, (b) => openProject(p, b))));

function measure() {
  const rule = Object.assign(document.createElement("span"), { textContent: "0".repeat(50) });
  terminal.append(rule);
  const width = rule.getBoundingClientRect().width / 50;
  rule.remove();
  const { paddingLeft, paddingRight } = getComputedStyle(terminal);
  columns = Math.max(30, Math.floor((terminal.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)) / width));
  if (state) redraw();
}
openProject(DATA.examples[0], $("projects").firstChild);
const observer = new ResizeObserver(measure);
observer.observe(terminal.parentElement);
document.fonts?.ready.then(measure);

// Copy
for (const b of document.querySelectorAll(".code-block button")) {
  b.addEventListener("click", async () => {
    const pre = b.previousElementSibling;
    try {
      await navigator.clipboard.writeText(pre.textContent);
      b.textContent = "Copied";
    } catch {
      getSelection().selectAllChildren(pre);
      b.textContent = "Selected: copy it yourself";
    }
    setTimeout(() => (b.textContent = "Copy"), 2500);
  });
}
