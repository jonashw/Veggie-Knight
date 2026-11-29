// Slice Party: the things that get thrown. Each kind is drawn once into a small picture (a "sprite") and reused.
// A thing can be cut along any line: the two halves are the same sprite clipped to either side of the cut.
//
//   const s = sprite({ kind: "disco", label: "2024" });   // { canvas, r }
//   new Thing(spriteSpec, { x, y, vx, vy })
//   thing.cut(angle)  -> two half-things flying apart

const cache = new Map();
const TAU = Math.PI * 2;

function make(r) {
  const c = document.createElement("canvas");
  c.width = c.height = Math.ceil(r * 2 + 8);
  return c;
}

function hash(i, j) {
  const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

function roundRect(g, x, y, w, h, rad) {
  g.beginPath();
  g.moveTo(x + rad, y);
  g.arcTo(x + w, y, x + w, y + h, rad);
  g.arcTo(x + w, y + h, x, y + h, rad);
  g.arcTo(x, y + h, x, y, rad);
  g.arcTo(x, y, x + w, y, rad);
  g.closePath();
}

function banner(g, text, w, h, fill, ink) {
  roundRect(g, -w / 2, -h / 2, w, h, h / 3);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = "rgba(0,0,0,.55)";
  g.stroke();
  g.fillStyle = ink;
  g.font = `800 ${Math.round(h * 0.74)}px system-ui, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, 0, h * 0.04);
}

// ---- the disco ball: mirror tiles on a sphere, with the year on a band across the middle ----
function drawDisco(g, r, { label, gold = false }) {
  g.save();
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.clip();
  const base = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
  base.addColorStop(0, gold ? "#fff3b0" : "#f4f6fb");
  base.addColorStop(1, gold ? "#8a6a12" : "#5a6070");
  g.fillStyle = base;
  g.fillRect(-r, -r, r * 2, r * 2);
  const LAT = 10, LON = 16, tilt = 0.35;
  for (let i = 0; i < LAT; i++)
    for (let j = 0; j < LON; j++) {
      const la0 = -Math.PI / 2 + (i / LAT) * Math.PI, la1 = -Math.PI / 2 + ((i + 1) / LAT) * Math.PI;
      const lo0 = (j / LON) * TAU, lo1 = ((j + 1) / LON) * TAU;
      const pts = [[la0, lo0], [la0, lo1], [la1, lo1], [la1, lo0]].map(([la, lo]) => {
        let x = Math.cos(la) * Math.sin(lo), y = Math.sin(la), z = Math.cos(la) * Math.cos(lo);
        const y2 = y * Math.cos(tilt) - z * Math.sin(tilt), z2 = y * Math.sin(tilt) + z * Math.cos(tilt);
        return { x: x * r, y: y2 * r, z: z2 };
      });
      if (pts.reduce((s, p) => s + p.z, 0) <= 0) continue; // the far side
      const light = 38 + hash(i, j) * 44 + (pts[0].z > 0.5 ? 14 : 0);
      g.beginPath();
      pts.forEach((p, k) => (k ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.closePath();
      g.fillStyle = gold ? `hsl(${42 + hash(j, i) * 10},80%,${light}%)` : `hsl(${215 + hash(j, i) * 40},${14 + hash(i, j) * 30}%,${light}%)`;
      g.fill();
      g.strokeStyle = "rgba(20,20,30,.55)";
      g.lineWidth = 1.2;
      g.stroke();
    }
  const shine = g.createRadialGradient(-r * 0.4, -r * 0.45, 0, -r * 0.4, -r * 0.45, r * 0.55);
  shine.addColorStop(0, "rgba(255,255,255,.85)");
  shine.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = shine;
  g.fillRect(-r, -r, r * 2, r * 2);
  g.restore();
  g.lineWidth = 3;
  g.strokeStyle = "rgba(0,0,0,.6)";
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.stroke();
  if (label) banner(g, label, r * 1.5, r * 0.62, gold ? "#fff7d6" : "#fff", "#12121a");
}

// ---- a top hat ----
function drawHat(g, r) {
  const w = r * 1.0, h = r * 1.15;
  g.fillStyle = "#15151c";
  g.strokeStyle = "rgba(255,255,255,.35)";
  g.lineWidth = 2;
  g.beginPath();
  g.ellipse(0, r * 0.55, r * 1.05, r * 0.26, 0, 0, TAU);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(-w / 2, r * 0.55);
  g.lineTo(-w / 2, -h * 0.55);
  g.ellipse(0, -h * 0.55, w / 2, r * 0.16, 0, Math.PI, 0, true);
  g.lineTo(w / 2, r * 0.55);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = "#2a2a36";
  g.beginPath();
  g.ellipse(0, -h * 0.55, w / 2, r * 0.16, 0, 0, TAU);
  g.fill();
  g.fillStyle = "#f2c94c";
  g.fillRect(-w / 2, r * 0.18, w, r * 0.2);
}

// ---- the New Year's baby: a round head in a top hat ----
function drawBaby(g, r) {
  g.fillStyle = "#f6c7a4";
  g.strokeStyle = "rgba(0,0,0,.5)";
  g.lineWidth = 3;
  g.beginPath();
  g.arc(0, r * 0.18, r * 0.82, 0, TAU);
  g.fill();
  g.stroke();
  for (const sx of [-1, 1]) {
    g.beginPath();
    g.arc(sx * r * 0.84, r * 0.2, r * 0.16, 0, TAU);
    g.fill();
    g.stroke();
  }
  g.fillStyle = "#222";
  for (const sx of [-1, 1]) {
    g.beginPath();
    g.arc(sx * r * 0.3, r * 0.1, r * 0.09, 0, TAU);
    g.fill();
  }
  g.fillStyle = "rgba(240,100,110,.45)";
  for (const sx of [-1, 1]) {
    g.beginPath();
    g.arc(sx * r * 0.5, r * 0.36, r * 0.14, 0, TAU);
    g.fill();
  }
  g.strokeStyle = "#8a3a3a";
  g.lineWidth = 3;
  g.beginPath();
  g.arc(0, r * 0.38, r * 0.22, 0.15 * Math.PI, 0.85 * Math.PI);
  g.stroke();
  g.save();
  g.translate(0, -r * 0.62);
  g.rotate(-0.12);
  g.scale(0.62, 0.62);
  drawHat(g, r);
  g.restore();
}

// ---- a person on a medallion: the picture (when there is one and real people are on) or a plain silhouette ----
function drawPerson(g, r, { label, caption, image, fit }) {
  g.save();
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.clip();
  const bg = g.createLinearGradient(0, -r, 0, r);
  bg.addColorStop(0, "#5b6bd6");
  bg.addColorStop(1, "#2a2f66");
  g.fillStyle = bg;
  g.fillRect(-r, -r, r * 2, r * 2);
  if (image && image.complete && image.naturalWidth && fit === "contain") {
    // logos and posters: the whole picture on a light disc, nothing cut off
    g.fillStyle = "#f1f1f4";
    g.fillRect(-r, -r, r * 2, r * 2);
    const k = Math.min((r * 1.5) / image.naturalWidth, (r * 1.5) / image.naturalHeight);
    const w = image.naturalWidth * k, h = image.naturalHeight * k;
    g.drawImage(image, -w / 2, -h / 2, w, h);
  } else if (image && image.complete && image.naturalWidth) {
    const k = Math.max((r * 2) / image.naturalWidth, (r * 2) / image.naturalHeight);
    const w = image.naturalWidth * k, h = image.naturalHeight * k;
    g.drawImage(image, -w / 2, -h / 2 + (h > r * 2 ? r * 0.08 : 0), w, h);
  } else {
    g.fillStyle = "rgba(255,255,255,.55)";
    g.beginPath();
    g.arc(0, -r * 0.2, r * 0.34, 0, TAU);
    g.fill();
    g.beginPath();
    g.ellipse(0, r * 0.78, r * 0.7, r * 0.6, 0, Math.PI, 0);
    g.fill();
  }
  g.restore();
  g.lineWidth = 6;
  g.strokeStyle = "#f2c94c";
  g.beginPath();
  g.arc(0, 0, r - 3, 0, TAU);
  g.stroke();
  if (label) {
    g.save();
    g.translate(0, r * 0.62);
    banner(g, label, r * 1.3, r * 0.5, "#f2c94c", "#1a1a20");
    g.restore();
  }
  if (caption) {
    g.save();
    g.translate(0, -r * 0.86);
    g.font = "700 " + Math.round(r * 0.2) + "px system-ui, sans-serif";
    g.textAlign = "center";
    g.fillStyle = "#fff";
    g.strokeStyle = "rgba(0,0,0,.7)";
    g.lineWidth = 4;
    g.strokeText(caption, 0, 0);
    g.fillText(caption, 0, 0);
    g.restore();
  }
}

// spec: { kind: "disco" | "gold" | "hat" | "baby" | "person", label?, caption?, image?, r }
export function sprite(spec) {
  const key = [spec.kind, spec.label || "", spec.caption || "", spec.image ? spec.image.src : "", spec.r, spec.fit || ""].join("|");
  let s = cache.get(key);
  // a picture that was still loading when the sprite was made gets drawn again once it has arrived
  if (s && s.waiting && spec.image && spec.image.complete && spec.image.naturalWidth) s = null;
  if (s) return s;
  const r = spec.r;
  const canvas = make(r);
  const g = canvas.getContext("2d");
  g.translate(canvas.width / 2, canvas.height / 2);
  if (spec.kind === "disco") drawDisco(g, r, spec);
  else if (spec.kind === "gold") drawDisco(g, r, { label: spec.label, gold: true });
  else if (spec.kind === "hat") drawHat(g, r);
  else if (spec.kind === "baby") drawBaby(g, r);
  else if (spec.kind === "person") drawPerson(g, r, spec);
  s = { canvas, r, waiting: !!(spec.image && !(spec.image.complete && spec.image.naturalWidth)) };
  cache.set(key, s);
  return s;
}

export class Thing {
  constructor(spec, { x, y, vx, vy, spin, points = 1, round = null }) {
    this.spec = spec;
    this.r = spec.r;
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.rot = 0;
    this.spin = spin;
    this.points = points;
    this.round = round;
    this.half = 0; // 0 whole, -1 and +1 the two halves
    this.phi = 0;
    this.age = 0;
  }
  step(dt, g) {
    this.vy += g * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.rot += this.spin * dt;
    this.age += dt;
  }
  draw(ctx) {
    const s = sprite(this.spec);
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rot);
    if (this.half) {
      const L = this.r * 2.5;
      ctx.rotate(this.phi);
      ctx.beginPath();
      ctx.rect(-L, this.half > 0 ? 0 : -L, L * 2, L);
      ctx.rotate(-this.phi);
      ctx.clip();
    }
    ctx.drawImage(s.canvas, -s.canvas.width / 2, -s.canvas.height / 2);
    ctx.restore();
  }
  // Cut along a line going through the middle at `angle` (the swipe's direction, on screen). Returns the two halves.
  cut(angle, pushSpeed = 220) {
    const local = angle - this.rot; // the line, in the thing's own turned frame
    return [-1, 1].map((side) => {
      const h = new Thing(this.spec, { x: this.x, y: this.y, vx: this.vx, vy: this.vy, spin: this.spin, points: 0, round: null });
      h.half = side;
      h.phi = local;
      h.rot = this.rot;
      // the halves leave sideways to the cut: normal to the swipe
      const nx = -Math.sin(angle) * side, ny = Math.cos(angle) * side;
      h.vx += nx * pushSpeed;
      h.vy += ny * pushSpeed - 60;
      h.spin = this.spin + side * 2.2;
      return h;
    });
  }
}
