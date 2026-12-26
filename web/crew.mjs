// The crew on the page: every agent drawn as a piece of street furniture. Opus is a barrel, Sonnet a cone and Haiku a bollard.
const INK = "#2a1533";
const CREAM = "#fff6df";

/** Shape per model: body, where the eyes go and how tall it is (the parcel is carried on top). */
const BODIES = {
  opus: {
    eyes: 30,
    tall: 72,
    body: (c) => `<rect x="13" y="12" width="38" height="56" rx="8" fill="${c}"/><path d="M13 42h38v8H13zM13 56h38v5H13z" fill="${CREAM}"/>`,
  },
  sonnet: {
    eyes: 44,
    tall: 66,
    body: (c) => `<path d="M32 22 48 64H16z" fill="${c}" stroke="${c}" stroke-width="8" stroke-linejoin="round"/><path d="m21.5 53-2.7 7h26.400l-2.7-7z" fill="${CREAM}"/><rect x="7" y="62" width="50" height="7" rx="3" fill="${c}"/>`,
  },
  haiku: {
    eyes: 48,
    tall: 60,
    body: (c) => `<path d="M17 68V50a15 15 0 0 1 30 0v18z" fill="${c}"/><path d="M17 58h30v5H17z" fill="${CREAM}"/>`,
  },
};

/** What tells each agent apart: its color in Claude Code and the tool it carries. */
const LOOKS = {
  planner: { color: "#b98cff", tool: `<path d="M55 40 47 62l1 6 5-4 8-22z" fill="#ffc800"/><path d="m47 62 1 6 5-4z" fill="${CREAM}"/>` },
  expert: { color: "#ff9d42", tool: `<path d="M13 18h38v5H13z" fill="${INK}"/><circle cx="32" cy="19" r="7" fill="${CREAM}" stroke="${INK}" stroke-width="2"/>` },
  senior: { color: "#5fd08a", tool: `<g fill="none" stroke="${INK}" stroke-width="2.5"><circle cx="24" cy="30" r="7.5"/><circle cx="40" cy="30" r="7.5"/></g><path d="M22 40q5-4 10 0 5-4 10 0-5 5-10 1-5 4-10-1z" fill="${INK}"/>` },
  implementer: { color: "#69a8ff", tool: `<path d="M19 28a13 13 0 0 1 26 0z" fill="#ffc800"/><rect x="14" y="26" width="36" height="5" rx="2.5" fill="#ffc800"/>` },
  "pr-reviewer": { color: "#ff6d7f", tool: `<circle cx="39" cy="44" r="8.5" fill="none" stroke="${CREAM}" stroke-width="3"/><path d="m45 50 9 9" stroke="${CREAM}" stroke-width="4" stroke-linecap="round"/>` },
  visual: { color: "#ff9ed2", tool: `<path d="M17 25q3-12 17-10 14 2 12 9-14 5-29 1z" fill="${CREAM}"/><path d="m33 15 2-5" stroke="${CREAM}" stroke-width="3" stroke-linecap="round"/>` },
  finder: { color: "#58d5e0", tool: `<path d="M32 35v-9" stroke="#58d5e0" stroke-width="3"/><circle cx="32" cy="24" r="4" fill="#ffc800"/>` },
  mechanic: { color: "#ffc800", tool: `<path d="M53 66V50" stroke="${CREAM}" stroke-width="5" stroke-linecap="round"/><path d="M48 42v5a5 5 0 0 0 10 0v-5" fill="none" stroke="${CREAM}" stroke-width="4" stroke-linecap="round"/>` },
};

/** How tall the figure of a model is, in units of its drawing. */
export const tall = (model) => BODIES[model].tall;

/** An agent without a look of its own would break the page without warning: better to stop the build. */
export function figure({ name, model }) {
  const look = LOOKS[name];
  const shape = BODIES[model];
  if (!look || !shape) throw new Error(`web/crew.mjs has no drawing for the agent ${name} (${model})`);
  const eye = (x) => `<circle cx="${x}" cy="${shape.eyes}" r="5" fill="#fff"/><circle cx="${x + 1.5}" cy="${shape.eyes}" r="2.5" fill="${INK}"/>`;
  const leg = (x) => `<path class="leg" d="M${x} 66v11h5" fill="none" stroke="${look.color}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `<svg class="figure" viewBox="0 0 64 80" aria-hidden="true">${leg(24)}${leg(37)}<g class="body">${shape.body(look.color)}<g class="eyes">${eye(24)}${eye(40)}</g>${look.tool}</g></svg>`;
}

/** Sample requests and who handles each one. */
export const JOBS = [
  { text: "Add a dark mode", steps: [["planner", "Three small steps"], ["implementer", "Written, with tests"], ["pr-reviewer", "Nothing to fix"]] },
  { text: "Checkout fails sometimes", steps: [["expert", "Found it: a race"], ["implementer", "Test first, then the fix"], ["senior", "I would approve it"]] },
  { text: "Where do we check the login?", steps: [["finder", "src/auth/login.ts:42"]] },
  { text: "Match the Figma design", steps: [["visual", "The gap is 8px off"], ["implementer", "Now it matches"]] },
  { text: "Rename this in 40 files", steps: [["mechanic", "40 files renamed"]] },
];
