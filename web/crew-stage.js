// The crew at work: each agent strolls along its model's lane and, when a request comes in, they pass the parcel along.
{
  const stage = $("stage");
  const parcel = $("parcel");
  const bubble = $("bubble");
  const pause = $("pause");
  const still = matchMedia("(prefers-reduced-motion:reduce)");
  const agents = [...stage.querySelectorAll(".agent")].map((el) => {
    const mates = [...el.parentElement.querySelectorAll(".agent")];
    return { el, name: el.dataset.name, figure: el.querySelector(".figure"), tall: Number(el.dataset.tall), top: 0, slot: (mates.indexOf(el) + 0.5) / mates.length, x: 0, goal: 0, speed: 0, rest: 0, busy: false };
  });
  const byName = Object.fromEntries(agents.map((a) => [a.name, a]));
  let width = 0;
  let paused = false;
  let visible = false;
  let job = 0;
  let script = null; // what is left of the current request, as a generator
  let holder = null; // who carries the parcel
  let hop = null; // the parcel in the air: { from, to, t }

  const spot = (a) => ({ x: a.x, y: a.top });
  const place = (el, { x, y }) => (el.style.transform = `translate(${x}px,${y}px)`);
  const walk = (a, x, speed) => Object.assign(a, { goal: x, speed });
  const arrived = (a) => a.x === a.goal;

  function* wait(seconds) {
    for (let left = seconds; left > 0; ) left -= yield;
  }
  function* until(done) {
    while (!done()) yield;
  }
  function* throwTo(a) {
    hop = { from: holder ? spot(holder) : { x: -30, y: spot(a).y }, to: a, t: 0 };
    holder = null;
    yield* until(() => !hop);
    holder = a;
  }

  function* perform({ steps }) {
    const brisk = Math.max(130, width / 4.5);
    const team = steps.map(([name]) => byName[name]);
    for (const a of team) a.busy = true;
    parcel.hidden = false;
    place(parcel, { x: -30, y: 0 });
    walk(team[0], 44, brisk);
    yield* until(() => arrived(team[0]));
    for (const [i, a] of team.entries()) {
      yield* throwTo(a);
      $("steps").children[i].className = "now";
      a.el.classList.add("working");
      bubble.textContent = steps[i][1];
      bubble.hidden = false;
      yield* wait(1.9);
      a.el.classList.remove("working");
      const next = team[i + 1];
      const sameLane = next?.el.parentElement === a.el.parentElement;
      const meeting = next ? (width * (i + 1)) / team.length - (sameLane ? 40 : 0) : width - 44;
      walk(a, meeting, brisk);
      if (next) walk(next, meeting + (sameLane ? 64 : 0), brisk);
      yield* until(() => arrived(a) && (!next || arrived(next)));
      bubble.hidden = true;
      $("steps").children[i].className = "done";
      if (i) team[i - 1].busy = false;
    }
    hop = { from: spot(holder), to: null, t: 0 };
    holder = null;
    yield* until(() => !hop);
    parcel.hidden = true;
    for (const a of team) a.busy = false;
    yield* wait(3);
    start((job + 1) % DATA.jobs.length);
  }

  function start(i, chosen) {
    job = i;
    const pressed = $("jobs").children[i];
    markPressed($("jobs"), pressed);
    // On a phone the requests are a strip: keep the current one in view without moving the page
    $("jobs").scrollLeft = pressed.offsetLeft - $("jobs").offsetLeft - 16;
    // Read out only what someone chose, not every request that comes round on its own
    if (chosen) $("said").textContent = DATA.jobs[i].steps.map(([name, says]) => `${name}: ${says}`).join(". ");
    $("steps").replaceChildren(
      ...DATA.jobs[i].steps.map(([name, says]) => {
        const li = document.createElement("li");
        const who = Object.assign(document.createElement("b"), { textContent: name });
        li.append(who, ` ${byName[name].el.dataset.model}`, Object.assign(document.createElement("span"), { textContent: says }));
        return li;
      }),
    );
    hop = holder = null;
    parcel.hidden = bubble.hidden = true;
    const names = DATA.jobs[i].steps.map(([name]) => name);
    for (const a of agents) {
      a.busy = false;
      a.el.classList.remove("working");
      a.el.classList.toggle("chosen", names.includes(a.name));
    }
    script = perform(DATA.jobs[i]);
    script.next();
  }

  function stroll(a, dt) {
    if (a.busy || !arrived(a)) return;
    a.rest -= dt;
    if (a.rest > 0) return;
    const room = Math.max(14, width / 6 - 60);
    a.rest = 0.6 + Math.random() * 2;
    walk(a, a.slot * width + (Math.random() * 2 - 1) * room, 26 + Math.random() * 16);
  }

  function step(dt) {
    script.next(dt);
    for (const a of agents) {
      stroll(a, dt);
      const left = a.goal - a.x;
      const move = Math.min(Math.abs(left), a.speed * dt);
      if (left) a.el.classList.toggle("back", left < 0);
      a.x = move === Math.abs(left) ? a.goal : a.x + Math.sign(left) * move;
      a.el.classList.toggle("walking", move > 0);
      a.el.classList.toggle("fast", a.busy);
    }
    if (hop) {
      hop.t = Math.min(1, hop.t + dt / 0.55);
      const to = hop.to ? spot(hop.to) : { x: width + 40, y: hop.from.y };
      const y = hop.from.y + (to.y - hop.from.y) * hop.t - Math.sin(hop.t * Math.PI) * 34;
      place(parcel, { x: hop.from.x + (to.x - hop.from.x) * hop.t, y });
      if (hop.t === 1) hop = null;
    } else if (holder) place(parcel, spot(holder));
    render();
  }

  function render() {
    for (const a of agents) {
      a.el.style.transform = `translateX(${a.x}px)`;
      // A name under someone passing by would be unreadable
      const crowded = a !== holder && agents.some((b) => b !== a && (b === holder || (b.busy && !a.busy)) && b.el.parentElement === a.el.parentElement && Math.abs(b.x - a.x) < 84);
      a.el.classList.toggle("unnamed", crowded);
    }
    if (holder && !bubble.hidden) {
      const { x, y } = spot(holder);
      const half = bubble.offsetWidth / 2 + 6;
      place(bubble, { x: Math.min(width - half, Math.max(half, x)), y: y - 30 });
    }
  }

  let last = 0;
  let frame = 0;
  function tick(now) {
    step(Math.min(0.05, (now - last) / 1000));
    last = now;
    frame = requestAnimationFrame(tick);
  }
  function update() {
    cancelAnimationFrame(frame);
    const moving = visible && !paused && !still.matches;
    stage.classList.toggle("frozen", !moving);
    pause.hidden = still.matches;
    pause.textContent = paused ? "Play" : "Pause";
    if (!moving) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function resize() {
    const before = width;
    width = stage.clientWidth;
    for (const a of agents) {
      // Top of the head, where the parcel rests
      a.top = a.el.parentElement.offsetTop + a.el.offsetTop + a.figure.getBoundingClientRect().height * (1 - a.tall / 80);
      a.x = before ? (a.x / before) * width : a.slot * width;
      a.goal = before ? (a.goal / before) * width : a.x;
    }
    render();
  }

  $("jobs").append(
    ...DATA.jobs.map(({ text }, i) =>
      button(text, () => {
        paused = false;
        start(i, true);
        update();
      }),
    ),
  );
  pause.addEventListener("click", () => {
    paused = !paused;
    update();
  });
  still.addEventListener("change", () => {
    if (still.matches) start(job); // do not leave the parcel in the air
    update();
  });
  resize();
  start(0);
  new ResizeObserver(resize).observe(stage);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    update();
  }).observe(stage);
}
