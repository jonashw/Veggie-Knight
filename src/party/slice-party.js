// Slice Party: Veggie Knight for the Party Wall, played with your hands.
// One person holds up fingers to launch; anyone swipes a hand to slice. See README "Slice Party".
//
// Launch: a count of 1 to 7 fingers held still about half a second (6 and 7 = two hands close together)
// throws that many things, once. Moving hands never launch. A round is over when its things have all landed
// or been cut; its score shows, and another launch can start any time, even in the middle of a round.
// Throw: N disco balls labelled 202N (plus a bonus now and then). Year: N of that year's president or pop star
// (pictures from a private pack, and only while "Real people" is on).
// Pick the year: N fingers calls the year 202N (7 = a surprise year) and a topic (sports, movies, memes, music,
// celebs). Things from several years fly up; slice only the called year's. Right +2, wrong -1, and each cut shows its year.
//
// Frames from the camera stay in this page. Nothing is recorded or sent anywhere.

import { createHandTracker, createLaunchDetector } from "../../lib/hp-hand-track.js";
import { createPerf } from "../../lib/hp-perf.js";
import { createHotkeys } from "../../lib/hp-hotkeys.js";
import { sprite, Thing } from "./things.js";
import { createPack } from "./pack.js";

const W = 1280, H = 720, G = 900;
const $ = (id) => document.getElementById(id);
const canvas = $("stage"), ctx = canvas.getContext("2d");
canvas.width = W;
canvas.height = H;
const video = $("video");
const COLORS = ["#7fd1c7", "#ffd166", "#ef6f6c", "#a78bfa", "#6bcB77", "#ff9ff3"];
const pack = createPack();

// ---------- settings ----------
const DEFAULTS = { mode: "throw", topic: "sports", who: "president", stars: "top", real: false, bonus: true, auto: false, knobs: true, settings: false, showCam: true, holdMs: 500, minSpeed: 700 };
let S = { ...DEFAULTS };
try { S = { ...DEFAULTS, ...JSON.parse(localStorage.getItem("hp-slice-party") || "{}") }; } catch { /* no storage: defaults */ }
S.auto = /[#&]auto\b/.test(location.hash) ? true : S.auto;
if (/#.*\bwall\b/.test(location.hash)) S.knobs = false; // on the Party Wall the stage is clear; K brings the controls back
const save = () => { try { localStorage.setItem("hp-slice-party", JSON.stringify(S)); } catch { /* fine */ } };

// ---------- the game ----------
const game = {
  things: [],
  pending: [], // things waiting for their turn in a launch
  parts: [], // sparks
  floats: [], // "+1"
  banners: [], // round results
  rounds: new Set(),
  blades: new Map(),
  score: 0,
  roundNo: 0,
  stats: { launched: 0, cut: 0, lost: 0 },
};

function specFor(kind, extra = {}) {
  return { kind, r: kind === "hat" ? 56 : kind === "baby" ? 66 : 68, ...extra };
}

// what a launch of `count` throws, as [{ spec, points }]
const TOPICS = { sports: "Sports", movies: "Movies", memes: "Memes", music: "Music", celebs: "Celebs" };
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Pick the year: about half the throw is from the called year, the rest are decoys from other years, same topic
function pickLoadout(count) {
  const all = pack.facts(S.topic);
  const years = [...new Set(all.map((f) => f.year))].sort();
  let year = 2020 + count;
  if (count === 7 || !years.includes(year)) year = years.length ? years[Math.floor(Math.random() * years.length)] : 2020 + Math.min(count, 6);
  const right = shuffle(all.filter((f) => f.year === year));
  const wrong = shuffle(all.filter((f) => f.year !== year));
  const n = Math.max(4, Math.min(7, count + 2));
  const nRight = Math.min(right.length, Math.max(1, Math.ceil(n / 2)));
  const chosen = shuffle([...right.slice(0, nRight).map((f) => [f, true]), ...wrong.slice(0, n - nRight).map((f) => [f, false])]);
  const list = chosen.map(([f, ok]) => ({
    spec: specFor("person", { r: 72, label: "", caption: f.name, image: S.real && f.image ? f.image : null, fit: f.kind === "face" ? "cover" : "contain", fact: { year: f.year, ok } }),
    points: ok ? 2 : -1,
  }));
  return { title: `${year} ${TOPICS[S.topic] || ""}`.trim(), list, call: year, right: nRight };
}

function loadout(count) {
  if (S.mode === "pick") return pickLoadout(count);
  const year = 2020 + count;
  const list = [];
  if (S.mode === "year") {
    const people = pack.list(year, S.who);
    // pop stars: the year's top star, or (All five) the year's list in rank order, starting over after the fifth
    const pick = (i) => (!people.length ? null : S.who === "popstar" && S.stars === "all" ? people[i % people.length] : people[0]);
    for (let i = 0; i < count; i++) {
      const entry = pick(i);
      const showPicture = S.real && entry && entry.image;
      const caption = S.real && entry && entry.name ? entry.name : S.who === "president" ? "President" : "Pop star";
      list.push({ spec: specFor("person", { r: count > 5 ? 66 : 74, label: String(year), caption, image: showPicture ? entry.image : null }), points: 1 });
    }
    return { title: `${year} ${S.who === "president" ? "president" : S.stars === "all" ? "pop stars" : "top pop star"}`, list };
  }
  const r = count > 5 ? 62 : 70;
  for (let i = 0; i < count; i++) list.push({ spec: specFor("disco", { r, label: String(year) }), points: 1 });
  if (S.bonus && Math.random() < 0.5) {
    const roll = Math.random();
    if (roll < 0.5) list.push({ spec: specFor("gold", { r: 74, label: "2027" }), points: 3 });
    else if (roll < 0.85) for (let i = 0; i < 2; i++) list.push({ spec: specFor("hat"), points: 2 });
    else list.push({ spec: specFor("baby"), points: 5 });
  }
  return { title: String(year), list };
}

function launch(count, from = "you") {
  count = Math.max(1, Math.min(7, count | 0));
  const { title, list, call, right } = loadout(count);
  if (!list.length) { say(S.mode === "pick" ? "Pick the year needs the picture pack's facts (Settings, Load picture pack)." : "Nothing to throw."); return null; }
  const round = { id: ++game.roundNo, title, total: list.length, cut: 0, lost: 0, points: 0, done: false, pick: S.mode === "pick", right: right || 0, found: 0, wrong: 0 };
  if (round.pick) {
    game.banners.push({ text: `Slice only ${call}`, sub: TOPICS[S.topic] || "", t: performance.now(), perfect: false, call: true });
    if (game.banners.length > 4) game.banners.shift();
  }
  game.rounds.add(round);
  game.stats.launched += list.length;
  const pattern = ["fan", "rise", "cross"][Math.floor(Math.random() * 3)];
  const n = list.length;
  const now = performance.now();
  list.forEach((it, i) => {
    const r = it.spec.r;
    const apex = H * (0.12 + Math.random() * 0.28);
    let x, y = H + r, vx;
    if (pattern === "cross") {
      const left = i % 2 === 0;
      x = left ? -r : W + r;
      y = H * (0.8 + Math.random() * 0.15);
      vx = (left ? 1 : -1) * (260 + Math.random() * 220);
    } else if (pattern === "rise") {
      x = W * (0.12 + (0.76 * (i + 0.5)) / n);
      vx = (Math.random() - 0.5) * 70;
    } else {
      const gap = Math.min(170, (W * 0.74) / n); // wide enough that the things do not overlap as they leave
      x = W / 2 + (i - (n - 1) / 2) * gap;
      vx = (x - W / 2) * 0.35;
    }
    const vy = -Math.sqrt(2 * G * Math.max(60, y - apex));
    const t = new Thing(it.spec, { x, y, vx, vy, spin: (Math.random() - 0.5) * 4.5, points: it.points, round });
    game.pending.push({ at: now + i * 130, thing: t });
  });
  return round;
}

function finishCheck(round) {
  if (!round || round.done || round.cut + round.lost < round.total) return;
  round.done = true;
  game.rounds.delete(round);
  const perfect = round.cut === round.total;
  if (round.pick) {
    const all = round.found === round.right && !round.wrong;
    game.banners.push({ text: `${round.title}: found ${round.found} of ${round.right}${round.wrong ? `, ${round.wrong} wrong` : all ? "  ✓ perfect" : ""}`, sub: (round.points >= 0 ? "+" : "") + round.points, t: performance.now(), perfect: all });
    if (game.banners.length > 4) game.banners.shift();
    return;
  }
  game.banners.push({
    text: `${round.title}: ${round.cut} of ${round.total}${perfect ? "  ✓ all sliced" : ""}`,
    sub: `+${round.points}`,
    t: performance.now(),
    perfect,
  });
  if (game.banners.length > 4) game.banners.shift();
}

// ---------- slicing ----------
function segDist(ax, ay, bx, by, px, py) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function sparks(x, y, color, n = 16) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, v = 120 + Math.random() * 380;
    game.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, life: 0.5 + Math.random() * 0.4, age: 0, color });
  }
}

function slice(thing, angle, blade, now) {
  const i = game.things.indexOf(thing);
  if (i < 0) return;
  game.things.splice(i, 1);
  game.things.push(...thing.cut(angle));
  let pts = thing.points;
  const fact = thing.spec.fact;
  if (fact) {
    // Pick the year: no swipe bonus; the cut says which year the thing was from
    game.score = Math.max(0, game.score + pts);
    game.stats.cut++;
    if (thing.round) {
      thing.round.cut++;
      thing.round.points += pts;
      if (fact.ok) thing.round.found++; else thing.round.wrong++;
      finishCheck(thing.round);
    }
    game.floats.push({ x: thing.x, y: thing.y, text: `${fact.year} ${fact.ok ? "✓ +2" : "✗ −1"}`, t: now, big: true, color: fact.ok ? "#7be07b" : "#ff7a7a" });
    sparks(thing.x, thing.y, fact.ok ? "#7be07b" : "#ff7a7a");
    return;
  }
  blade.swipeHits = now - blade.lastHit < 380 ? blade.swipeHits + 1 : 1;
  blade.lastHit = now;
  if (blade.swipeHits >= 3) {
    pts += 1;
    game.floats.push({ x: thing.x, y: thing.y - thing.r - 26, text: `${blade.swipeHits} in one swipe!`, t: now, big: true });
  }
  game.score += pts;
  game.stats.cut++;
  if (thing.round) {
    thing.round.cut++;
    thing.round.points += pts;
    finishCheck(thing.round);
  }
  game.floats.push({ x: thing.x, y: thing.y, text: "+" + pts, t: now });
  sparks(thing.x, thing.y, thing.spec.kind === "gold" ? "#ffe27a" : "#e8ecff");
}

// One hand (or mouse, or autopilot hand) at a place. A fast enough stroke slices whatever the stroke passes through.
function pointer(id, x, y, now, color) {
  let b = game.blades.get(id);
  if (!b) {
    b = { id, x, y, t: now, speed: 0, trail: [], color: color || COLORS[game.blades.size % COLORS.length], lastSeen: now, lastHit: -1e9, swipeHits: 0 };
    game.blades.set(id, b);
  }
  const dt = Math.max(0.006, (now - b.t) / 1000);
  const len = Math.hypot(x - b.x, y - b.y);
  b.speed = b.speed * 0.45 + (len / dt) * 0.55;
  if (b.speed >= S.minSpeed && len > 1) {
    const angle = Math.atan2(y - b.y, x - b.x);
    for (const th of game.things.slice()) {
      if (th.half) continue;
      if (segDist(b.x, b.y, x, y, th.x, th.y) <= th.r * 0.92 + 8) slice(th, angle, b, now);
    }
  }
  b.trail.push({ x, y, t: now });
  while (b.trail.length && now - b.trail[0].t > 260) b.trail.shift();
  b.x = x; b.y = y; b.t = now; b.lastSeen = now;
}

// ---------- autopilot: virtual hands that launch and slice by themselves ----------
const auto = { nextLaunch: 0, hold: null, swipes: [], targeted: new WeakSet() };
function autoStep(now) {
  if (!S.auto) { auto.hold = null; auto.swipes.length = 0; return; }
  if (!auto.hold && now >= auto.nextLaunch && game.rounds.size < 2) {
    auto.hold = { n: 1 + Math.floor(Math.random() * 7), since: now };
  }
  if (auto.hold && now - auto.hold.since >= S.holdMs) {
    launch(auto.hold.n, "autopilot");
    auto.nextLaunch = now + 3800 + Math.random() * 2400;
    auto.hold = null;
  }
  // start a swipe at a ball that is up and not yet aimed at; two virtual hands at most
  if (auto.swipes.length < 2) {
    const cand = game.things.filter((t) => !t.half && !auto.targeted.has(t) && t.y > 90 && t.y < H - 90 && t.age > 0.25);
    if (cand.length && Math.random() < 0.18) {
      const t = cand[Math.floor(Math.random() * cand.length)];
      auto.targeted.add(t);
      const lead = 0.16;
      const px = t.x + t.vx * lead, py = t.y + t.vy * lead + 0.5 * G * lead * lead;
      const a = (Math.random() < 0.5 ? -1 : 1) * (0.25 + Math.random() * 0.8);
      const miss = Math.random() < 0.12 ? 150 : 0;
      const reach = 190;
      const dx = Math.cos(a) * reach, dy = Math.sin(a) * reach;
      auto.swipes.push({ id: "auto" + (auto.swipes.some((s) => s.id === "auto1") ? 2 : 1), x0: px - dx, y0: py - dy + miss, x1: px + dx, y1: py + dy + miss, t0: now, dur: 170 });
    }
  }
  auto.swipes = auto.swipes.filter((s) => {
    const k = Math.min(1, (now - s.t0) / s.dur);
    pointer(s.id, s.x0 + (s.x1 - s.x0) * k, s.y0 + (s.y1 - s.y0) * k, now, s.id === "auto1" ? COLORS[0] : COLORS[1]);
    if (k >= 1) game.blades.delete(s.id);
    return k < 1;
  });
}

// ---------- hands from the camera ----------
let tracker = null, launcher = createLaunchDetector({ holdMs: S.holdMs }), camOn = false, camBusy = false;
let seen = { hands: [], cands: [], at: 0 };
const MARGIN = 0.08; // the outer 8% of the picture (where tracking is poorest) is not needed to reach the screen edge
const mapX = (x) => Math.max(0, Math.min(1, (x - MARGIN) / (1 - 2 * MARGIN))) * W;
const mapY = (y) => Math.max(0, Math.min(1, (y - MARGIN) / (1 - 2 * MARGIN))) * H;
const colorOf = (id) => COLORS[id % COLORS.length];

function cameraStep(now) {
  if (!camOn || !tracker) return;
  const r = tracker.detect(video, now);
  if (!r.fresh) return;
  const live = new Set();
  for (const h of r.hands) {
    const id = "h" + h.id;
    live.add(id);
    pointer(id, mapX(h.tip.x), mapY(h.tip.y), now, colorOf(h.id));
  }
  for (const id of [...game.blades.keys()]) if (id[0] === "h" && !live.has(id)) game.blades.delete(id);
  const res = launcher.update(r.hands, now);
  seen = { hands: r.hands, cands: res.candidates, at: now };
  if (res.fired) {
    launch(res.fired.count, "hands");
    flash = { x: mapX(res.fired.at.x), y: mapY(res.fired.at.y), n: res.fired.count, t: now };
  }
  camStats.reads++;
  camStats.ms += r.ms;
}
let flash = null;
const camStats = { reads: 0, ms: 0, t0: 0 };

async function startCam() {
  if (camOn || camBusy) return;
  if (!window.HPCamera || !HPCamera.supported()) {
    say("This page cannot ask for a camera here: it needs https or localhost. Mouse and touch still work.");
    return;
  }
  camBusy = true;
  say("");
  try {
    await HPCamera.start({ video, width: 640, height: 480, fps: 30 });
    say("Loading the hand model (the first time it downloads, about 8 MB)…");
    if (!tracker) tracker = await createHandTracker({ numHands: 4 });
  } catch (e) {
    camBusy = false;
    say(window.HPCamera ? HPCamera.message(e) : String(e));
    return;
  }
  camBusy = false;
  camOn = true;
  camStats.reads = 0; camStats.ms = 0; camStats.t0 = performance.now();
  say("");
  syncUI();
}
function stopCam() {
  camOn = false;
  if (window.HPCamera) HPCamera.stop();
  for (const id of [...game.blades.keys()]) if (id[0] === "h") game.blades.delete(id);
  seen = { hands: [], cands: [], at: 0 };
  launcher.reset();
  syncUI();
}
function say(t) { $("msg").textContent = t || ""; }

// ---------- mouse and touch: drag to slice ----------
function toStage(e) {
  const r = canvas.getBoundingClientRect();
  const k = Math.min(r.width / W, r.height / H);
  return { x: (e.clientX - r.left - (r.width - W * k) / 2) / k, y: (e.clientY - r.top - (r.height - H * k) / 2) / k };
}
const down = new Set();
canvas.addEventListener("pointerdown", (e) => { down.add(e.pointerId); canvas.setPointerCapture(e.pointerId); const p = toStage(e); pointer("p" + e.pointerId, p.x, p.y, performance.now(), "#ffffff"); });
canvas.addEventListener("pointermove", (e) => { if (!down.has(e.pointerId)) return; const p = toStage(e); pointer("p" + e.pointerId, p.x, p.y, performance.now(), "#ffffff"); });
const up = (e) => { down.delete(e.pointerId); game.blades.delete("p" + e.pointerId); };
canvas.addEventListener("pointerup", up);
canvas.addEventListener("pointercancel", up);

// ---------- frame ----------
const perf = createPerf({
  toy: "slice-party",
  lines: () => [`hand reads ${camStats.reads ? (camStats.reads / Math.max(0.001, (performance.now() - camStats.t0) / 1000)).toFixed(0) : "–"}/s · model ${camStats.reads ? (camStats.ms / camStats.reads).toFixed(0) : "–"} ms · things ${game.things.length}`],
  info: () => ({ camera: camOn ? "on" : "off", delegate: tracker ? tracker.delegate : "none" }),
});
perf.watchFrames();
let lastT = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, lastT ? (now - lastT) / 1000 : 0.016);
  lastT = now;
  cameraStep(now);
  autoStep(now);
  // things waiting for their turn in a launch
  for (let i = game.pending.length - 1; i >= 0; i--) if (game.pending[i].at <= now) { game.things.push(game.pending[i].thing); game.pending.splice(i, 1); }
  for (const t of game.things) t.step(dt, G);
  for (const p of game.parts) { p.age += dt; p.vy += G * 0.6 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
  game.parts = game.parts.filter((p) => p.age < p.life);
  // landed things
  game.things = game.things.filter((t) => {
    if (t.y > H + t.r + 60 && t.vy > 0) {
      if (!t.half && t.round) { t.round.lost++; game.stats.lost++; finishCheck(t.round); }
      return false;
    }
    if (t.x < -400 || t.x > W + 400) {
      if (!t.half && t.round) { t.round.lost++; game.stats.lost++; finishCheck(t.round); }
      return false;
    }
    return true;
  });
  for (const [id, b] of game.blades) if (now - b.lastSeen > 450 && id[0] === "h") game.blades.delete(id);
  draw(now);
}

function draw(now) {
  ctx.clearRect(0, 0, W, H);
  // backdrop: deep party colours that turn slowly
  const hue = (now / 90) % 360;
  const bg = ctx.createRadialGradient(W / 2, H * 0.55, 60, W / 2, H * 0.55, W * 0.75);
  bg.addColorStop(0, `hsl(${hue},45%,22%)`);
  bg.addColorStop(1, `hsl(${(hue + 60) % 360},50%,6%)`);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  for (const t of game.things) t.draw(ctx);

  for (const p of game.parts) {
    ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
  }
  ctx.globalAlpha = 1;

  // blades: a trail and a glowing cursor for each hand
  for (const b of game.blades.values()) {
    const fast = b.speed >= S.minSpeed;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (let i = 1; i < b.trail.length; i++) {
      const a = b.trail[i - 1], c = b.trail[i];
      const k = 1 - (now - c.t) / 260;
      ctx.strokeStyle = b.color;
      ctx.globalAlpha = Math.max(0, k) * (fast ? 0.95 : 0.35);
      ctx.lineWidth = (fast ? 14 : 6) * Math.max(0.2, k);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(c.x, c.y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const gl = ctx.createRadialGradient(b.x, b.y, 2, b.x, b.y, fast ? 44 : 30);
    gl.addColorStop(0, "#fff");
    gl.addColorStop(0.25, b.color);
    gl.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gl;
    ctx.beginPath(); ctx.arc(b.x, b.y, fast ? 44 : 30, 0, 6.283); ctx.fill();
  }

  // launch rings: a hand that is held up still fills a ring; at full it throws
  if (camOn && now - seen.at < 400) {
    for (const c of seen.cands) {
      if (!(c.progress > 0)) continue;
      const x = mapX(c.at.x), y = mapY(c.at.y);
      ring(x, y, c.progress, c.count, 2020 + c.count);
    }
  }
  if (S.auto && auto.hold) ring(150, H - 150, Math.min(1, (now - auto.hold.since) / S.holdMs), auto.hold.n, 2020 + auto.hold.n);
  if (flash && now - flash.t < 700) {
    const k = (now - flash.t) / 700;
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(flash.x, flash.y, 50 + k * 160, 0, 6.283); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  for (const f of game.floats) {
    const k = (now - f.t) / (f.big ? 1100 : 700);
    if (k >= 1) continue;
    ctx.globalAlpha = 1 - k;
    ctx.font = `800 ${f.big ? 40 : 30}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillStyle = f.color || (f.big ? "#ffe27a" : "#fff");
    ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.lineWidth = 5;
    ctx.strokeText(f.text, f.x, f.y - k * 60);
    ctx.fillText(f.text, f.x, f.y - k * 60);
  }
  ctx.globalAlpha = 1;
  game.floats = game.floats.filter((f) => now - f.t < 1200);

  // the score, and the result of each finished round
  ctx.textAlign = "right";
  ctx.font = "800 64px system-ui, sans-serif";
  ctx.fillStyle = "#fff"; ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.lineWidth = 8;
  ctx.strokeText(String(game.score), W - 28, 78);
  ctx.fillText(String(game.score), W - 28, 78);
  ctx.font = "600 20px system-ui, sans-serif";
  ctx.fillStyle = "rgba(255,255,255,.7)";
  ctx.fillText("score", W - 30, 104);
  game.banners = game.banners.filter((b) => now - b.t < 4200);
  game.banners.forEach((b, i) => {
    const age = now - b.t;
    ctx.globalAlpha = age > 3400 ? Math.max(0, 1 - (age - 3400) / 800) : Math.min(1, age / 150);
    ctx.textAlign = "center";
    ctx.font = "800 44px system-ui, sans-serif";
    ctx.strokeStyle = "rgba(0,0,0,.65)"; ctx.lineWidth = 8;
    const y = H * 0.42 + i * 62 - (game.banners.length - 1) * 31;
    ctx.fillStyle = b.call ? "#7fd1c7" : b.perfect ? "#ffe27a" : "#fff";
    ctx.strokeText(`${b.text}   ${b.sub}`, W / 2, y);
    ctx.fillText(`${b.text}   ${b.sub}`, W / 2, y);
  });
  ctx.globalAlpha = 1;

  // a hint while nothing is going on
  const idle = game.things.length === 0 && game.pending.length === 0 && !game.banners.length;
  if (idle) {
    ctx.textAlign = "center";
    ctx.font = "700 34px system-ui, sans-serif";
    ctx.fillStyle = "rgba(255,255,255,.85)";
    ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.lineWidth = 6;
    const lines = camOn
      ? ["Hold up 1 to 5 fingers, still, to throw that many.", "Two hands together make 6 or 7. Swipe fast to slice."]
      : ["Press a number key (1 to 7) or a Throw button.", "Drag to slice. Start the camera to play with your hands."];
    lines.forEach((l, i) => { ctx.strokeText(l, W / 2, H * 0.5 + i * 46); ctx.fillText(l, W / 2, H * 0.5 + i * 46); });
  }
  if (S.auto) {
    ctx.textAlign = "left";
    ctx.font = "700 22px system-ui, sans-serif";
    ctx.fillStyle = "#7fd1c7";
    ctx.fillText("AUTOPILOT", 24, H - 22);
  }
}

function ring(x, y, p, n, year) {
  ctx.lineWidth = 10;
  ctx.strokeStyle = "rgba(255,255,255,.25)";
  ctx.beginPath(); ctx.arc(x, y, 52, 0, 6.283); ctx.stroke();
  ctx.strokeStyle = "#ffe27a";
  ctx.beginPath(); ctx.arc(x, y, 52, -Math.PI / 2, -Math.PI / 2 + p * 6.283); ctx.stroke();
  ctx.textAlign = "center";
  ctx.font = "800 54px system-ui, sans-serif";
  ctx.fillStyle = "#fff"; ctx.strokeStyle = "rgba(0,0,0,.6)"; ctx.lineWidth = 6;
  ctx.strokeText(String(n), x, y + 19);
  ctx.fillText(String(n), x, y + 19);
  ctx.font = "700 22px system-ui, sans-serif";
  const tag = S.mode === "pick" ? (n === 7 ? "surprise year" : "pick " + year) : S.mode === "year" ? String(year) : "× " + year;
  ctx.strokeText(tag, x, y + 88);
  ctx.fillText(tag, x, y + 88);
}

// ---------- hotkeys and the control sheet ----------
const toggle = (key, on, off) => { S[key] = !S[key]; save(); syncUI(); return S[key] ? on : off; };
const actions = [
  { id: "camera", label: "Camera", what: "turns the camera on or off", key: "c", run: () => (camOn ? (stopCam(), "Camera off") : (startCam(), "Camera starting")) },
  { id: "auto", label: "Autopilot", what: "lets virtual hands launch and slice by themselves", key: "a", run: () => toggle("auto", "Autopilot on", "Autopilot off") },
  { id: "throw", label: "Throw mode", what: "throws disco balls labelled with the year", key: "t", run: () => (S.mode = "throw", save(), syncUI(), "Throw mode") },
  { id: "year", label: "Year mode", what: "throws that year's president or pop star", key: "y", run: () => (S.mode = "year", save(), syncUI(), "Year mode") },
  { id: "pick", label: "Pick the year", what: "calls a year; slice only that year's things", key: "p", run: () => (S.mode = "pick", save(), syncUI(), "Pick the year") },
  { id: "topic", label: "Next topic", what: "Pick the year: sports, movies, memes, music, celebs", key: "o", run: () => { const k = Object.keys(TOPICS); S.topic = k[(k.indexOf(S.topic) + 1) % k.length]; save(); syncUI(); return "Topic: " + TOPICS[S.topic]; } },
  { id: "real", label: "Real people", what: "shows real people's pictures in Year mode (private party only)", key: "r", run: () => toggle("real", "Real people on", "Real people off") },
  { id: "fullscreen", label: "Full screen", what: "fills the screen with the game", key: "g", run: () => { if (document.fullscreenElement) document.exitFullscreen(); else $("wrap").requestFullscreen && $("wrap").requestFullscreen(); return "Full screen"; } },
  { id: "knobs", label: "Knobs", what: "shows and hides the whole control sheet", key: "k", run: () => toggle("knobs", "Knobs shown", "Knobs hidden") },
  { id: "settings", label: "Settings", what: "shows the keys, where you can change any of them", key: "s", run: () => toggle("settings", "Settings shown", "Settings hidden") },
  ...[1, 2, 3, 4, 5, 6, 7].map((n) => ({ id: "launch" + n, label: `Throw ${n}`, what: `launches ${n} ${S.mode === "year" ? "people" : "disco balls"} (the year ${2020 + n})`, key: String(n), run: () => (launch(n, "key"), `Throw ${n}: ${2020 + n}`) })),
  perf.hotkey(),
];
const keys = createHotkeys({ storageKey: "hp-slice-party-keys", actions });

function buildSheet() {
  $("launches").innerHTML = [1, 2, 3, 4, 5, 6, 7].map((n) => `<button data-n="${n}" title="Throws ${n}, as if you held up ${n} finger${n > 1 ? "s" : ""}">${n} <small>${2020 + n}</small> <kbd data-key-for="launch${n}"></kbd></button>`).join("");
  $("launches").querySelectorAll("button").forEach((b) => (b.onclick = () => launch(+b.dataset.n, "button")));
  perf.mountControls($("perfRow"), { spec, keys });
  keys.decorate(document.body);
  paintKeys();
}
function paintKeys() {
  $("keyList").innerHTML = keys.list().map((k) => `<span>${k.label}</span><kbd data-key-for="${k.id}"></kbd>`).join("");
  keys.decorate($("keyList"));
}
keys.onChange(() => { paintKeys(); keys.decorate(document.body); });
$("resetKeys").onclick = () => { keys.reset(); paintKeys(); keys.decorate(document.body); };

function syncUI() {
  document.querySelectorAll("input[name=mode]").forEach((r) => (r.checked = r.value === S.mode));
  document.querySelectorAll("input[name=who]").forEach((r) => (r.checked = r.value === S.who));
  document.querySelectorAll("input[name=stars]").forEach((r) => (r.checked = r.value === S.stars));
  document.querySelectorAll("input[name=topic]").forEach((r) => (r.checked = r.value === S.topic));
  $("topic").hidden = S.mode !== "pick";
  $("who").hidden = S.mode !== "year";
  $("stars").hidden = S.mode !== "year" || S.who !== "popstar";
  $("real").checked = S.real;
  $("bonus").checked = S.bonus;
  $("auto").checked = S.auto;
  $("showCam").checked = S.showCam;
  $("sheet").classList.toggle("hidden", !S.knobs);
  $("settings").hidden = !S.settings;
  $("hold").value = S.holdMs; $("holdV").textContent = (S.holdMs / 1000).toFixed(1) + " s";
  $("speedK").value = S.minSpeed; $("speedV").textContent = S.minSpeed + " px/s";
  $("camBtn").textContent = camOn ? "Stop camera" : "Start camera";
  $("camOn").style.display = camOn ? "flex" : "none";
  video.style.display = camOn && S.showCam ? "block" : "none";
  $("packNote").textContent = pack.size() ? `${pack.size()} pictures from ${pack.source()}` : "No picture pack: Year mode throws silhouettes.";
}
document.querySelectorAll("input[name=mode]").forEach((r) => (r.onchange = () => { S.mode = r.value; save(); syncUI(); }));
document.querySelectorAll("input[name=topic]").forEach((r) => (r.onchange = () => { S.topic = r.value; save(); syncUI(); }));
document.querySelectorAll("input[name=who]").forEach((r) => (r.onchange = () => { S.who = r.value; save(); syncUI(); }));
document.querySelectorAll("input[name=stars]").forEach((r) => (r.onchange = () => { S.stars = r.value; save(); syncUI(); }));
$("real").onchange = (e) => { S.real = e.target.checked; save(); syncUI(); };
$("bonus").onchange = (e) => { S.bonus = e.target.checked; save(); };
$("auto").onchange = (e) => { S.auto = e.target.checked; save(); syncUI(); };
$("showCam").onchange = (e) => { S.showCam = e.target.checked; save(); syncUI(); };
$("camBtn").onclick = () => (camOn ? stopCam() : startCam());
$("hold").oninput = (e) => { S.holdMs = +e.target.value; launcher = createLaunchDetector({ holdMs: S.holdMs }); save(); syncUI(); };
$("speedK").oninput = (e) => { S.minSpeed = +e.target.value; save(); syncUI(); };
$("fsBtn").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : $("wrap").requestFullscreen && $("wrap").requestFullscreen());
$("knobBtn").onclick = () => { S.knobs = !S.knobs; save(); syncUI(); };
$("packFiles").onchange = async (e) => {
  try { const n = await pack.loadFiles(e.target.files); say(`Picture pack loaded: ${n} pictures.`); } catch (err) { say("Picture pack: " + err.message); }
  syncUI();
};
if (window.HPCamera) HPCamera.onChange((e) => { if (e.kind === "lost" && camOn) { stopCam(); say("The camera went away. Plug it back in and press Start camera."); } });

// ---------- the speed run: plays the game hands off, as every House Party toy does ----------
function spec() {
  const was = { auto: S.auto, mode: S.mode };
  return {
    seconds: 40,
    steps: [
      { at: 1, mark: "autopilot on", run: () => { S.auto = true; syncUI(); } },
      { at: 2, mark: "throw 3", run: () => { S.mode = "throw"; syncUI(); launch(3); } },
      { at: 7, mark: "throw 5", run: () => launch(5) },
      { at: 12, mark: "year 4", run: () => { S.mode = "year"; syncUI(); launch(4); } },
      { at: 18, mark: "year 7", run: () => launch(7) },
      { at: 24, mark: "throw 6", run: () => { S.mode = "throw"; syncUI(); launch(6); } },
      { at: 26, mark: "pick 3", run: () => { S.mode = "pick"; syncUI(); launch(3); } },
      { at: 30, mark: "throw 7 and 2 together", run: () => { S.mode = "throw"; syncUI(); launch(7); launch(2); } },
      { at: 35, mark: "throw 4", run: () => launch(4) },
    ],
    done: () => { S.auto = was.auto; S.mode = was.mode; syncUI(); },
  };
}

// ---------- start ----------
buildSheet();
syncUI();
(async () => {
  const base = new URLSearchParams(location.search).get("pack") || "private/";
  try { await pack.loadFrom(base); syncUI(); } catch { /* no pack: silhouettes */ }
})();
window.slicePartyGame = { game, launch, pointer, S, pack, camState: () => ({ camOn, hands: seen.hands.length }) }; // for tests and the speed run
requestAnimationFrame(frame);
if (/#perfrun\b/.test(location.hash)) perf.autorun(spec());
