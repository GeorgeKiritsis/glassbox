export function createPlayer({ root, steps, phases, speeds, render, tour }) {
  let total = steps * phases;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const narrowQuery = matchMedia("(max-width: 820px)");
  const q = (s) => root.querySelector(s);
  const playBtn = q('[data-act="play"]');
  const scrub = q('[data-act="scrub"]');
  const speedBtns = [...root.querySelectorAll("[data-speed]")];
  const themeBtn = q('[data-act="theme"]');
  const isDark = () => getComputedStyle(document.documentElement).colorScheme.includes("dark");
  const syncTheme = () => themeBtn?.setAttribute("aria-checked", String(isDark()));
  scrub.max = String(total - 1);

  let pos = 0;
  let speed = 0;
  let playing = false;
  let touched = false;
  let visible = true;
  let raf = 0;
  let last = 0;
  let enteredAt = -Infinity;
  let shownKey = -1;
  let holdUntil = 0;
  let restart = false;

  const hash = new URLSearchParams(location.hash.slice(1));
  if (hash.get("theme")) document.documentElement.dataset.theme = hash.get("theme");
  if (hash.has("speed")) speed = Math.min(speeds.length - 1, Number(hash.get("speed")) || 0);
  if (hash.has("step")) {
    touched = true;
    const step = Math.min(steps - 1, Number(hash.get("step")) || 0);
    pos = step * phases + Math.min(phases - 1, Number(hash.get("phase")) || 0);
  }

  if (Number(hash.get("rate")) > 0) speeds = speeds.map((s, k) => (k === speed ? { ...s, rate: Number(hash.get("rate")) } : s));

  function state(now) {
    const k = Math.min(total - 1, Math.floor(pos));
    const detail = speeds[speed].detail;
    if (k !== shownKey) {
      shownKey = k;
      enteredAt = detail && !reduce ? now : -Infinity;
    }
    const frac = Math.min(1, (now - enteredAt) / Math.min(650, 700 / speeds[speed].rate));
    return { step: Math.floor(k / phases), phase: detail ? k % phases : phases - 1, frac: detail ? frac : 1, detail, narrow: narrowQuery.matches };
  }

  function paint(now = performance.now()) {
    const s = state(now);
    render(s);
    scrub.value = String(Math.floor(pos));
    playBtn.dataset.playing = String(playing);
    playBtn.setAttribute("aria-label", playing ? "Pause" : "Play");
    speedBtns.forEach((b, k) => b.setAttribute("aria-pressed", String(k === speed)));
    root.classList.toggle("sw-fast", !s.detail);
    return s;
  }

  function advance(now, dt) {
    if (now < holdUntil) return;
    if (restart) {
      restart = false;
      pos = 0;
      speed = 0;
    }
    pos += dt * speeds[speed].rate;
    const touring = tour && !touched;
    if (touring && speed === 0 && pos >= tour.explainSteps * phases) speed = tour.fastSpeed;
    if (pos >= total - 1) {
      pos = total - 1;
      if (touring) {
        holdUntil = now + tour.hold;
        restart = true;
      } else playing = false;
    }
  }

  function tick(now) {
    raf = 0;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    if (playing) advance(now, dt);
    const s = paint(now);
    if (visible && (playing || s.frac < 1)) raf = requestAnimationFrame(tick);
    else last = 0;
  }

  function wake() {
    if (!raf && visible) raf = requestAnimationFrame(tick);
  }

  function take() {
    touched = true;
    root.classList.add("sw-touched");
    holdUntil = 0;
    restart = false;
  }

  function moveTo(k, animate) {
    pos = Math.max(0, Math.min(total - 1, k));
    shownKey = Math.floor(pos);
    enteredAt = animate && !reduce ? performance.now() : -Infinity;
    paint();
    wake();
  }

  function stepBy(d) {
    take();
    playing = false;
    if (!speeds[speed].detail) speed = 0;
    moveTo(Math.floor(pos) + d, true);
  }

  function toggle() {
    take();
    if (!playing && pos >= total - 1) pos = 0;
    playing = !playing;
    paint();
    wake();
  }

  root.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.act === "play") toggle();
    else if (b.dataset.act === "prev") stepBy(-1);
    else if (b.dataset.act === "next") stepBy(1);
    else if (b.dataset.act === "theme") {
      document.documentElement.dataset.theme = isDark() ? "light" : "dark";
      syncTheme();
      render.retheme?.();
      paint();
    } else if (b.dataset.speed) {
      take();
      speed = Number(b.dataset.speed);
      shownKey = -1;
      paint();
      wake();
    }
  });

  scrub.addEventListener("input", () => {
    take();
    playing = false;
    moveTo(Number(scrub.value), false);
  });

  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest?.('[role="tablist"]') || (e.key === " " && e.target.closest?.("button, a"))) return;
    if (root.querySelector("#sw-tab-animation")?.hidden) return;
    if (e.key === " ") toggle();
    else if (e.key === "ArrowRight") stepBy(e.shiftKey ? phases : 1);
    else if (e.key === "ArrowLeft") stepBy(e.shiftKey ? -phases : -1);
    else if (e.key === "Home" || e.key === "End") {
      take();
      playing = false;
      moveTo(e.key === "Home" ? 0 : total - 1, false);
    } else return;
    e.preventDefault();
  });

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) wake();
  }).observe(root);

  render.retheme?.();
  syncTheme();
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (document.documentElement.dataset.theme) return;
    syncTheme();
    render.retheme?.();
    paint();
  });
  if (touched) root.classList.add("sw-touched");
  if (!touched && !reduce && tour) playing = true;
  if (hash.get("play") === "1") playing = true;
  const scenario = hash.get("scenario") && root.querySelector(`[data-scenario="${CSS.escape(hash.get("scenario"))}"]`);
  if (scenario) {
    const [from, run] = [pos, playing];
    setTimeout(() => {
      scenario.click();
      moveTo(from, false);
      playing = run;
      paint();
      wake();
    });
  }
  addEventListener("resize", () => {
    paint();
    wake();
  });
  paint();
  wake();
  document.body.dataset.ready = "1";
  window.__sw = {
    info: () => ({ steps, phases, speeds: speeds.length }),
    seek: (step, phase = 0) => moveTo(step * phases + phase, false),
    speed: (k) => {
      take();
      playing = false;
      speed = Math.max(0, Math.min(speeds.length - 1, k));
      shownKey = -1;
      paint();
    },
    state: () => state(performance.now()),
    check: () =>
      (render.facts?.(state(performance.now())) || [])
        .filter((f) => !f.node.textContent.includes(f.text))
        .map((f) => `${f.what}: page shows "${f.node.textContent.trim().slice(0, 60)}", model says "${f.text}"`),
  };
  return {
    reload(n) {
      steps = n;
      total = steps * phases;
      scrub.max = String(total - 1);
      take();
      playing = false;
      moveTo(0, false);
    },
  };
}
