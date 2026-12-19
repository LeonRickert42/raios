'use strict';
// Karte: Terrain-Erzeugung, Belegung, Wegfindung (A*)
const T_GRASS = 0, T_WATER = 1, T_ROCK = 2, T_SAND = 3;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class GameMap {
  constructor(w, h, players, seed) {
    this.w = w; this.h = h;
    this.rng = mulberry32(seed);
    this.terrain = new Uint8Array(w * h);
    this.ore = new Uint16Array(w * h);      // Erz pro Kachel (Ballen)
    this.bld = new Int32Array(w * h).fill(-1); // Gebäude-ID
    this.starts = [];
    this.generate(players);
  }
  idx(x, y) { return y * this.w + x; }
  inside(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }

  noise(scale) {
    const { w, h, rng } = this;
    const gw = Math.ceil(w / scale) + 2, gh = Math.ceil(h / scale) + 2;
    const g = Array.from({ length: gw * gh }, () => rng());
    const out = new Float32Array(w * h);
    const sm = (t) => t * t * (3 - 2 * t);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const fx = x / scale, fy = y / scale, ix = Math.floor(fx), iy = Math.floor(fy);
      const tx = sm(fx - ix), ty = sm(fy - iy);
      const a = g[iy * gw + ix], b = g[iy * gw + ix + 1], c = g[(iy + 1) * gw + ix], d = g[(iy + 1) * gw + ix + 1];
      out[y * w + x] = (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * ty;
    }
    return out;
  }

  generate(players) {
    const { w, h } = this;
    const n1 = this.noise(9), n2 = this.noise(4), n3 = this.noise(6);
    for (let i = 0; i < w * h; i++) {
      const v = n1[i] * 0.7 + n2[i] * 0.3;
      this.terrain[i] = v < 0.24 ? T_WATER : v < 0.29 ? T_SAND : n3[i] > 0.8 ? T_ROCK : T_GRASS;
    }
    // Rand
    for (let x = 0; x < w; x++) { this.terrain[x] = T_ROCK; this.terrain[(h - 1) * w + x] = T_ROCK; }
    for (let y = 0; y < h; y++) { this.terrain[y * w] = T_ROCK; this.terrain[y * w + w - 1] = T_ROCK; }

    // Startpositionen in Ecken (gegenüberliegend bei 2 Spielern)
    const m = 8;
    const corners = [[m, h - m - 3], [w - m - 3, m], [m, m], [w - m - 3, h - m - 3]];
    const order = players === 2 ? [0, 1] : players === 3 ? [0, 1, 2] : [0, 1, 2, 3];
    for (let p = 0; p < players; p++) {
      const [sx, sy] = corners[order[p]];
      this.starts.push({ x: sx, y: sy });
      this.clear(sx + 1, sy + 1, 9, T_GRASS);
      // Erzfeld nahe der Basis, Richtung Kartenmitte
      const dx = Math.sign(w / 2 - sx), dy = Math.sign(h / 2 - sy);
      this.oreField(sx + 1 + dx * 8, sy + 1 + dy * 3, 3.6, 0.9);
      this.oreField(sx + 1 + dx * 2, sy + 1 + dy * 9, 2.8, 0.8);
    }
    // Reiche Felder in der Mitte und an den Seiten
    this.oreField(w / 2, h / 2, 4.5, 1.0, true);
    this.oreField(w / 2, m + 2, 3, 0.85);
    this.oreField(w / 2, h - m - 3, 3, 0.85);
    this.oreField(m + 2, h / 2, 3, 0.85);
    this.oreField(w - m - 3, h / 2, 3, 0.85);
    this.ensureConnected();
  }

  clear(cx, cy, r, t) {
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      if (x < 1 || y < 1 || x >= this.w - 1 || y >= this.h - 1) continue;
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) this.terrain[this.idx(x, y)] = t;
    }
  }

  oreField(cx, cy, r, dens, rich) {
    cx = Math.round(cx); cy = Math.round(cy);
    this.clear(cx, cy, r + 1, T_GRASS);
    for (let y = cy - Math.ceil(r); y <= cy + r; y++) for (let x = cx - Math.ceil(r); x <= cx + r; x++) {
      if (!this.inside(x, y)) continue;
      const d = Math.hypot(x - cx, y - cy);
      if (d <= r && this.rng() < dens * (1.15 - d / r / 2)) {
        this.ore[this.idx(x, y)] = Math.round((rich ? 14 : 9) + this.rng() * 8 * (1 - d / r));
      }
    }
  }

  // Wasser/Fels zwischen Startpunkten durchbrechen, damit alle Basen erreichbar sind
  ensureConnected() {
    const s0 = this.starts[0];
    for (let k = 1; k < this.starts.length + 1; k++) {
      const t = k < this.starts.length ? this.starts[k] : { x: this.w / 2, y: this.h / 2 };
      if (this.findPath(s0.x + 1, s0.y + 4, Math.round(t.x + 1), Math.round(t.y + 4), false)) continue;
      let x = s0.x + 1, y = s0.y + 4;
      const tx = Math.round(t.x + 1), ty = Math.round(t.y + 4);
      while (x !== tx || y !== ty) {
        if (Math.abs(tx - x) > Math.abs(ty - y)) x += Math.sign(tx - x); else y += Math.sign(ty - y);
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const i = this.idx(Math.min(this.w - 2, Math.max(1, x + ox)), Math.min(this.h - 2, Math.max(1, y + oy)));
          if (this.terrain[i] === T_WATER || this.terrain[i] === T_ROCK) this.terrain[i] = T_SAND;
        }
      }
    }
  }

  terrainOk(x, y) {
    if (!this.inside(x, y)) return false;
    const t = this.terrain[this.idx(x, y)];
    return t === T_GRASS || t === T_SAND;
  }
  passable(x, y) { return this.terrainOk(x, y) && this.bld[this.idx(x, y)] < 0; }

  // A* mit 8 Richtungen; liefert Liste von Kacheln oder null. Bei unerreichbarem Ziel: nächste erreichbare Kachel.
  findPath(sx, sy, tx, ty, ignoreTargetBlock = true, maxNodes = 6000) {
    const { w, h } = this;
    if (!this.inside(tx, ty)) return null;
    const N = w * h;
    if (!this._g || this._g.length !== N) {
      this._g = new Float32Array(N); this._from = new Int32Array(N); this._seen = new Uint32Array(N); this._closed = new Uint32Array(N); this._stamp = 0;
    }
    const g = this._g, from = this._from, seen = this._seen, closed = this._closed;
    const stamp = ++this._stamp;
    const start = this.idx(sx, sy), goal = this.idx(tx, ty);
    const heur = (i) => { const dx = Math.abs((i % w) - tx), dy = Math.abs(((i / w) | 0) - ty); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
    const heap = [];
    const push = (i, f) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    g[start] = 0; seen[start] = stamp; from[start] = -1; push(start, heur(start));
    let best = start, bestH = heur(start), nodes = 0;
    while (heap.length) {
      const [, cur] = pop();
      if (closed[cur] === stamp) continue;
      closed[cur] = stamp;
      if (cur === goal) { best = cur; break; }
      const hh = heur(cur);
      if (hh < bestH) { bestH = hh; best = cur; }
      if (++nodes > maxNodes) break;
      const cx = cur % w, cy = (cur / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = cx + dx, ny = cy + dy;
        if (!this.inside(nx, ny)) continue;
        const ni = ny * w + nx;
        const isGoal = ni === goal;
        if (!this.passable(nx, ny) && !(isGoal && ignoreTargetBlock && this.terrainOk(nx, ny))) continue;
        if (dx && dy && (!this.passable(cx + dx, cy) || !this.passable(cx, cy + dy))) continue;
        const ng = g[cur] + (dx && dy ? 1.414 : 1);
        if (seen[ni] !== stamp || ng < g[ni]) {
          seen[ni] = stamp; g[ni] = ng; from[ni] = cur;
          push(ni, ng + heur(ni));
        }
      }
    }
    if (best === start && start !== goal) return null;
    const path = [];
    for (let i = best; i !== -1 && i !== start; i = from[i]) path.push([i % w, (i / w) | 0]);
    path.reverse();
    return path;
  }
}
