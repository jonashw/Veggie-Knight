// Copied from jonashw/jons-house-party apps/web/public/toys/hp-hand-track.js. Change it there first, then copy it here.
// HPHandTrack: up to four hands from a webcam, as cursors and as launch counts. Made for the hand slicing game
// (Veggie Knight, Slice Party) and the hand speed page; meant for any House Party page that wants hands.
//
//   import { createHandTracker, createLaunchDetector } from "./hp-hand-track.js";
//   const tracker = await createHandTracker({ numHands: 4 });          // loads MediaPipe once, from a public CDN
//   const launch = createLaunchDetector({ holdMs: 500 });
//   // each frame:
//   const { hands, ms } = tracker.detect(video, performance.now());    // hands: [{ id, tip, palm, size, fingers, lm }]
//   const { candidates, fired } = launch.update(hands, performance.now());
//
// Coordinates are 0..1 across the picture and already mirrored (move your hand right, x grows), so a cursor
// drawn from them moves the way a mirror would. `tip` is the index fingertip (the cursor), `palm` the middle of
// the palm, `size` the wrist-to-knuckle length (how big the hand looks), `fingers` the fingers held up (0 to 5).
// Ids stay with a hand from frame to frame, so a cursor keeps its colour and a trail follows one hand.
//
// Launch counts: a finger count held still for holdMs fires once (count 1 to 5 from one hand). Two hands held
// close together add up, so 6 and 7 come from two hands (5+1, 5+2, 4+2, 3+3 and the like). Moving hands never
// launch, so slicing never throws anything. After it fires, the same count has to be dropped (hands lowered,
// moved, or the count changed) before it can fire again, and any launch rests for cooldownMs.
//
// Nothing is recorded or sent anywhere: frames stay on the device and only the numbers above leave this file.

const VERSION = "1.1.1";
const BASE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;
const MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task";

let loading = null;
function loadVision() {
  if (!loading) {
    loading = (async () => {
      const mod = await import(`${BASE}/vision_bundle.mjs`);
      const fileset = await mod.FilesetResolver.forVisionTasks(`${BASE}/wasm`);
      return Object.assign({}, mod, { fileset });
    })();
    loading.catch(() => {
      loading = null;
    });
  }
  return loading;
}

const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Fingers held up, 0 to 5. A finger counts when its tip is clearly farther from the wrist than its middle
// joint, which holds however the hand is turned. The thumb counts when its tip is away from the pinky's knuckle
// and not tucked against the index knuckle (out to the side, not folded across the palm).
export function countFingers(lm) {
  const wrist = lm[0];
  const size = d2(wrist, lm[9]) || 1e-6;
  let n = 0;
  for (const [tip, pip] of [
    [8, 6],
    [12, 10],
    [16, 14],
    [20, 18],
  ]) {
    if (d2(lm[tip], wrist) > d2(lm[pip], wrist) * 1.12) n++;
  }
  if (d2(lm[4], lm[17]) > d2(lm[3], lm[17]) * 1.04 && d2(lm[4], lm[5]) > size * 0.25) n++;
  return n;
}

export async function createHandTracker({ numHands = 4, delegate = "GPU", minConf = 0.5, mirror = true } = {}) {
  const vision = await loadVision();
  let usedDelegate = delegate;
  async function make(del) {
    return vision.HandLandmarker.createFromOptions(vision.fileset, {
      baseOptions: { modelAssetPath: MODEL, delegate: del },
      runningMode: "VIDEO",
      numHands,
      minHandDetectionConfidence: minConf,
      minHandPresenceConfidence: minConf,
      minTrackingConfidence: minConf,
    });
  }
  let marker;
  try {
    marker = await make(delegate);
  } catch (err) {
    console.warn("HPHandTrack: GPU delegate did not load, using CPU", err);
    usedDelegate = "CPU";
    marker = await make("CPU");
  }

  let prev = []; // hands of the last frame, for ids
  let nextId = 1;
  let lastVideoTime = -1;
  let last = { hands: [], ms: 0, fresh: false };

  function assign(hands) {
    // greedy nearest: each new hand takes the closest unclaimed old hand within reach, else a new id
    const taken = new Set();
    const pairs = [];
    hands.forEach((h, i) => prev.forEach((p, j) => pairs.push([d2(h.palm, p.palm), i, j])));
    pairs.sort((a, b) => a[0] - b[0]);
    const idOf = new Map();
    for (const [dist, i, j] of pairs) {
      if (dist > 0.35 || idOf.has(i) || taken.has(j)) continue;
      idOf.set(i, prev[j].id);
      taken.add(j);
    }
    hands.forEach((h, i) => (h.id = idOf.has(i) ? idOf.get(i) : nextId++));
  }

  return {
    delegate: usedDelegate,
    // Looks at the video's current picture (once per new picture). `fresh` is false when the camera has not
    // produced a new picture since the last call, so the caller can skip work. `ms` is the time the model took.
    detect(video, now = performance.now()) {
      if (!video || video.readyState < 2 || video.currentTime === lastVideoTime) return { ...last, fresh: false };
      lastVideoTime = video.currentTime;
      const t0 = performance.now();
      const res = marker.detectForVideo(video, now);
      const ms = performance.now() - t0;
      const hands = (res.landmarks || []).map((raw, k) => {
        const lm = raw.map((p) => ({ x: mirror ? 1 - p.x : p.x, y: p.y, z: p.z }));
        const palmPts = [0, 5, 9, 13, 17].map((i) => lm[i]);
        const palm = {
          x: palmPts.reduce((s, p) => s + p.x, 0) / 5,
          y: palmPts.reduce((s, p) => s + p.y, 0) / 5,
        };
        const side = res.handedness && res.handedness[k] && res.handedness[k][0] ? res.handedness[k][0].categoryName : "";
        return { id: 0, lm, tip: { x: lm[8].x, y: lm[8].y }, palm, size: d2(lm[0], lm[9]), fingers: countFingers(lm), side };
      });
      assign(hands);
      prev = hands;
      last = { hands, ms, fresh: true };
      return last;
    },
    close() {
      marker.close();
    },
  };
}

// Turns still, held finger counts into launches. See the top of this file for the rules.
export function createLaunchDetector({
  holdMs = 500,
  cooldownMs = 1200,
  graceMs = 250, // a one-frame misread of the count (or a tremor) does not restart the hold
  stillSpeed = 0.25, // palm travel, in hand-sizes per second, that still counts as "held still"
  closeFactor = 3.2, // two hands are "close together" when their palms are within this many hand-sizes
  minPair = 6, // a pair of hands only counts when their fingers add up to at least this
  maxCount = 7,
} = {}) {
  const track = new Map(); // hand id -> { x, y, t, speed }
  const holds = new Map(); // candidate key -> { since, spent }
  let lastFire = -1e9;
  let lastNow = null,
    gap = 33; // gap: how long between camera reads, smoothed (a slow device reads slowly)

  function speedOf(h, now) {
    const o = track.get(h.id);
    let speed = 0;
    if (o) {
      const dt = Math.max(1, now - o.t) / 1000;
      const inst = d2(h.palm, o) / (h.size || 0.1) / dt;
      speed = o.speed * 0.6 + inst * 0.4; // smoothed, so one jittery frame does not look like a wave
    }
    track.set(h.id, { x: h.palm.x, y: h.palm.y, t: now, speed });
    return speed;
  }

  return {
    update(hands, now = performance.now()) {
      if (lastNow != null) gap = gap * 0.8 + Math.min(1000, now - lastNow) * 0.2;
      lastNow = now;
      const grace = Math.max(graceMs, gap * 2.5); // a few missed reads in a row do not restart the hold
      const speeds = new Map(hands.map((h) => [h.id, speedOf(h, now)]));
      for (const id of [...track.keys()]) if (!hands.some((h) => h.id === id)) track.delete(id);

      const used = new Set();
      const cands = [];
      // pairs first: two close hands whose fingers add up to 6 or 7
      for (let i = 0; i < hands.length; i++)
        for (let j = i + 1; j < hands.length; j++) {
          const a = hands[i],
            b = hands[j];
          const sum = a.fingers + b.fingers;
          const near = d2(a.palm, b.palm) < closeFactor * Math.max(a.size, b.size);
          if (near && sum >= minPair && sum <= maxCount) {
            cands.push({
              key: `${a.id}+${b.id}:${sum}`,
              count: sum,
              ids: [a.id, b.id],
              at: { x: (a.palm.x + b.palm.x) / 2, y: (a.palm.y + b.palm.y) / 2 },
            });
            used.add(a.id);
            used.add(b.id);
          }
        }
      for (const h of hands) {
        if (used.has(h.id) || h.fingers < 1) continue;
        // a lone hand next to another close hand is part of a pair that does not add up: ignore it so that
        // "5 and 0" never fires a 5 by accident while the other hand is getting ready
        cands.push({ key: `${h.id}:${h.fingers}`, count: h.fingers, ids: [h.id], at: h.palm });
      }

      const live = new Set();
      let fired = null;
      for (const c of cands) {
        const still = c.ids.every((id) => (speeds.get(id) ?? 9) < stillSpeed);
        let hold = holds.get(c.key);
        if (!still) {
          c.progress = 0;
          continue; // a hold survives graceMs of motion or flicker (below), then starts over
        }
        live.add(c.key);
        if (!hold) {
          hold = { since: now, spent: false, seen: now };
          holds.set(c.key, hold);
        }
        hold.seen = now;
        c.progress = hold.spent ? 1 : Math.min(1, (now - hold.since) / holdMs);
        c.spent = hold.spent;
        if (!hold.spent && now - hold.since >= holdMs && now - lastFire >= cooldownMs && !fired) {
          hold.spent = true;
          lastFire = now;
          fired = { count: c.count, at: c.at };
        }
      }
      for (const [k, h] of [...holds]) if (!live.has(k) && now - h.seen > grace) holds.delete(k);
      return { candidates: cands, fired };
    },
    reset() {
      holds.clear();
      track.clear();
    },
  };
}
