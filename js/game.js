'use strict';
// Simulationskern
const TICKS_PER_SEC = 30;

class Game {
  constructor(opts) {
    this.opts = opts;
    const size = { small: 56, medium: 72, large: 92 }[opts.mapSize] || 72;
    this.map = new GameMap(size, size, opts.bots + 1, opts.seed || ((Math.random() * 1e9) | 0));
    this.tick = 0;
    this.nextId = 1;
    this.units = []; this.buildings = []; this.projectiles = []; this.effects = []; this.decals = [];
    this.byId = new Map();
    this.events = [];
    this.pathBudget = 0;
    this.over = null;
    this.players = [];
    for (let i = 0; i <= opts.bots; i++) {
      this.players.push({
        id: i, ai: i > 0, color: TEAM_COLORS[i], name: TEAM_NAMES[i],
        team: opts.alliedBots && i > 0 ? 1 : i,
        money: opts.money, prod: 0, use: 0, low: false, alive: true,
        queues: { base: null, def: null, inf: [], veh: [] },
        ready: { base: null, def: null },
        counts: {}, lastAttackNotice: -9999, kills: 0, lost: 0,
      });
    }
    const W = this.map.w, H = this.map.h;
    this.vis = new Uint8Array(W * H); // Sicht für Spieler 0: 0 unerkundet, 1 Nebel, 2 sichtbar
    this.bucketSize = 3;
    this.bw = Math.ceil(W / this.bucketSize); this.bh = Math.ceil(H / this.bucketSize);
    this.buckets = Array.from({ length: this.bw * this.bh }, () => []);

    this.players.forEach((p, i) => {
      const s = this.map.starts[i];
      this.addBuilding('hq', i, s.x, s.y, true);
      const cx = (s.x + 1.5) * TILE, cy = (s.y + 4.5) * TILE;
      const start = opts.startUnits === 'none' ? [] : ['tank', 'tank', 'rifle', 'rifle', 'rifle', 'rocketeer'];
      start.forEach((t, k) => this.addUnit(t, i, cx + ((k % 3) - 1) * 26, cy + Math.floor(k / 3) * 24));
    });
    this.updatePower();
    this.updateVision(true);
  }

  // ---------- Hilfen ----------
  enemies(a, b) { return this.players[a].team !== this.players[b].team; }
  emit(type, data) { this.events.push({ type, ...data }); }
  center(e) { return e.kind === 'b' ? [(e.tx + e.w / 2) * TILE, (e.ty + e.h / 2) * TILE] : [e.x, e.y]; }
  distTo(x, y, e) {
    if (e.kind === 'u') return Math.hypot(e.x - x, e.y - y);
    const rx = Math.max(e.tx * TILE, Math.min(x, (e.tx + e.w) * TILE));
    const ry = Math.max(e.ty * TILE, Math.min(y, (e.ty + e.h) * TILE));
    return Math.hypot(rx - x, ry - y);
  }
  tileOf(u) { return [Math.floor(u.x / TILE), Math.floor(u.y / TILE)]; }
  has(p, type) { return (this.players[p].counts[type] || 0) > 0; }
  reqMet(p, def) { return def.req.every((r) => this.has(p, r)); }

  // ---------- Erzeugen ----------
  addBuilding(type, owner, tx, ty, instant) {
    const d = BUILDINGS[type];
    const b = {
      id: this.nextId++, kind: 'b', type, owner, tx, ty, w: d.w, h: d.h,
      hp: d.hp, maxHp: d.hp, cooldown: 0, angle: Math.PI / 2, repairing: false,
      born: instant ? -999 : this.tick, flash: 0,
    };
    for (let y = ty; y < ty + d.h; y++) for (let x = tx; x < tx + d.w; x++) this.map.bld[this.map.idx(x, y)] = b.id;
    this.buildings.push(b); this.byId.set(b.id, b);
    const pl = this.players[owner];
    pl.counts[type] = (pl.counts[type] || 0) + 1;
    this.updatePower();
    if (d.freeUnit) {
      const pos = this.exitTile(b);
      if (pos) { const u = this.addUnit(d.freeUnit, owner, pos[0], pos[1]); u.order = { type: 'harvest' }; }
    }
    // Einheiten unter dem neuen Gebäude wegschieben
    for (const u of this.units) {
      const [ux, uy] = this.tileOf(u);
      if (this.map.bld[this.map.idx(ux, uy)] === b.id) { const p = this.exitTile(b); if (p) { u.x = p[0]; u.y = p[1]; u.path = null; } }
    }
    return b;
  }

  addUnit(type, owner, x, y) {
    const d = UNITS[type];
    const u = {
      id: this.nextId++, kind: 'u', type, owner, x, y, px: x, py: y,
      angle: -Math.PI / 2, tAngle: -Math.PI / 2, hp: d.hp, maxHp: d.hp,
      order: { type: 'idle' }, path: null, cooldown: 0, cargo: 0, scan: (Math.random() * 10) | 0,
      stuck: 0, lastX: x, lastY: y, flash: 0, recoil: 0,
    };
    this.units.push(u); this.byId.set(u.id, u);
    this.players[owner].counts[type] = (this.players[owner].counts[type] || 0) + 1;
    return u;
  }

  exitTile(b) {
    const m = this.map;
    for (let r = 0; r < 6; r++) {
      for (let x = b.tx - r; x < b.tx + b.w + r; x++) {
        const y = b.ty + b.h + r - 0;
        if (m.passable(x, y)) return [(x + 0.5) * TILE, (y + 0.5) * TILE];
      }
      for (let y = b.ty - r; y < b.ty + b.h + r; y++) for (const x of [b.tx - 1 - r, b.tx + b.w + r]) {
        if (m.passable(x, y)) return [(x + 0.5) * TILE, (y + 0.5) * TILE];
      }
    }
    return null;
  }

  // ---------- Bauen ----------
  canPlace(owner, type, tx, ty) {
    const d = BUILDINGS[type], m = this.map;
    for (let y = ty; y < ty + d.h; y++) for (let x = tx; x < tx + d.w; x++) {
      if (x < 1 || y < 1 || x >= m.w - 1 || y >= m.h - 1) return false;
      if (!m.passable(x, y)) return false;
      if (m.ore[m.idx(x, y)] > 0 && type !== 'refinery') return false;
    }
    for (const u of this.units) {
      if (u.owner !== owner && u.x >= tx * TILE - 4 && u.x <= (tx + d.w) * TILE + 4 && u.y >= ty * TILE - 4 && u.y <= (ty + d.h) * TILE + 4) return false;
    }
    for (const b of this.buildings) {
      if (b.owner !== owner) continue;
      const dx = Math.max(b.tx - (tx + d.w), tx - (b.tx + b.w), 0);
      const dy = Math.max(b.ty - (ty + d.h), ty - (b.ty + b.h), 0);
      if (Math.max(dx, dy) <= BUILD_RADIUS) return true;
    }
    return false;
  }

  place(owner, tab, tx, ty) {
    const p = this.players[owner], type = p.ready[tab];
    if (!type || !this.canPlace(owner, type, tx, ty)) return false;
    p.ready[tab] = null;
    this.addBuilding(type, owner, tx, ty);
    this.emit('placed', { owner, type, x: (tx + 1) * TILE, y: (ty + 1) * TILE });
    return true;
  }

  queue(owner, tab, type) {
    const p = this.players[owner];
    const isUnit = tab === 'inf' || tab === 'veh';
    const def = isUnit ? UNITS[type] : BUILDINGS[type];
    if (!this.reqMet(owner, def)) return false;
    if (isUnit) {
      if (!this.has(owner, def.from)) return false;
      if (p.queues[tab].length >= 12) return false;
      p.queues[tab].push({ type, progress: 0, spent: 0 });
    } else {
      if (!this.has(owner, 'hq') || p.queues[tab] || p.ready[tab]) return false;
      p.queues[tab] = { type, progress: 0, spent: 0 };
    }
    return true;
  }

  cancel(owner, tab, type) {
    const p = this.players[owner];
    if (tab === 'inf' || tab === 'veh') {
      const q = p.queues[tab];
      for (let i = q.length - 1; i >= 0; i--) if (q[i].type === type) { p.money += q[i].spent; q.splice(i, 1); return true; }
      return false;
    }
    if (p.ready[tab] === type) { p.money += BUILDINGS[type].cost; p.ready[tab] = null; return true; }
    if (p.queues[tab] && p.queues[tab].type === type) { p.money += p.queues[tab].spent; p.queues[tab] = null; return true; }
    return false;
  }

  updatePower() {
    for (const p of this.players) { p.prod = 0; p.use = 0; }
    for (const b of this.buildings) {
      const pw = BUILDINGS[b.type].power, p = this.players[b.owner];
      if (pw > 0) p.prod += Math.round(pw * (0.5 + 0.5 * b.hp / b.maxHp)); else p.use -= pw;
    }
    for (const p of this.players) {
      const wasLow = p.low;
      p.low = p.use > p.prod;
      if (p.low && !wasLow && !p.ai) this.emit('lowpower', { owner: p.id });
    }
  }

  updateProduction(p) {
    const rateBase = p.low ? 0.5 : 1;
    const cheat = p.ai ? (this.opts.difficulty === 'hard' ? 1.25 : this.opts.difficulty === 'easy' ? 0.75 : 1) : 1;
    const step = (item, def, mult) => {
      const rate = rateBase * mult * cheat;
      const costTick = (def.cost / def.time) * rate;
      if (item.spent + costTick > def.cost) { const rest = def.cost - item.spent; if (p.money >= rest) { p.money -= rest; item.spent = def.cost; item.progress = def.time; } return; }
      if (p.money < costTick) return;
      p.money -= costTick; item.spent += costTick; item.progress += rate;
    };
    for (const tab of ['base', 'def']) {
      const it = p.queues[tab];
      if (!it) continue;
      if (!this.has(p.id, 'hq')) { p.money += it.spent; p.queues[tab] = null; continue; }
      step(it, BUILDINGS[it.type], 1);
      if (it.progress >= BUILDINGS[it.type].time) {
        p.queues[tab] = null; p.ready[tab] = it.type;
        this.emit('ready', { owner: p.id, tab, type: it.type });
      }
    }
    for (const tab of ['inf', 'veh']) {
      const q = p.queues[tab];
      if (!q.length) continue;
      const it = q[0], def = UNITS[it.type];
      const n = p.counts[def.from] || 0;
      if (!n) continue;
      step(it, def, 1 + 0.35 * (n - 1));
      if (it.progress >= def.time) {
        const src = this.buildings.find((b) => b.owner === p.id && b.type === def.from && b.primary) ||
          this.buildings.find((b) => b.owner === p.id && b.type === def.from);
        const pos = src && this.exitTile(src);
        if (!pos) continue;
        q.shift();
        const u = this.addUnit(it.type, p.id, pos[0], pos[1]);
        if (def.harvester) u.order = { type: 'harvest' };
        else {
          const rally = p.rally;
          if (rally) this.orderMove([u], rally[0], rally[1], false);
          else this.orderMove([u], pos[0] + (Math.random() - 0.5) * 60, pos[1] + 30 + Math.random() * 30, false);
        }
        this.emit('unitready', { owner: p.id, type: it.type });
      }
    }
  }

  sell(owner, b) {
    if (!b || b.owner !== owner || b.kind !== 'b' || b.dead) return;
    const refund = Math.round(BUILDINGS[b.type].cost * 0.5 * (b.hp / b.maxHp));
    this.players[owner].money += refund;
    this.emit('sold', { owner, x: this.center(b)[0], y: this.center(b)[1] });
    this.removeBuilding(b, false);
  }

  // ---------- Befehle ----------
  orderMove(units, wx, wy, amove) {
    const m = this.map;
    const tx = Math.floor(wx / TILE), ty = Math.floor(wy / TILE);
    const spots = [];
    const used = new Set();
    // Freie Zielkacheln spiralförmig um den Zielpunkt verteilen
    for (let r = 0; spots.length < units.length && r < 12; r++) {
      for (let y = ty - r; y <= ty + r; y++) for (let x = tx - r; x <= tx + r; x++) {
        if (Math.max(Math.abs(x - tx), Math.abs(y - ty)) !== r) continue;
        if (!m.passable(x, y) || used.has(x + ',' + y)) continue;
        used.add(x + ',' + y); spots.push([x, y]);
      }
    }
    const list = [...units].sort((a, b) => Math.hypot(a.x - wx, a.y - wy) - Math.hypot(b.x - wx, b.y - wy));
    list.forEach((u, i) => {
      const s = spots[Math.min(i, spots.length - 1)] || [tx, ty];
      const inf = UNITS[u.type].inf;
      const ox = inf ? (Math.random() - 0.5) * 10 : 0, oy = inf ? (Math.random() - 0.5) * 10 : 0;
      u.order = { type: 'move', x: (s[0] + 0.5) * TILE + ox, y: (s[1] + 0.5) * TILE + oy, amove };
      u.path = null; u.needPath = true; u.stuck = 0;
    });
  }

  orderAttack(units, target) {
    for (const u of units) {
      if (!UNITS[u.type].weapon) continue;
      u.order = { type: 'attack', target: target.id, forced: true };
      u.path = null; u.needPath = true;
    }
  }

  orderHarvest(units, tx, ty) {
    for (const u of units) if (UNITS[u.type].harvester) { u.order = { type: 'harvest', tx, ty }; u.hstate = 'goto'; u.path = null; u.needPath = true; }
  }

  orderStop(units) { for (const u of units) { u.order = { type: 'idle' }; u.path = null; } }

  // ---------- Simulation ----------
  update() {
    this.tick++;
    this.pathBudget = 14;
    this.rebuildBuckets();
    for (const p of this.players) if (p.alive) this.updateProduction(p);
    for (const u of this.units) { u.px = u.x; u.py = u.y; if (!u.dead) this.updateUnit(u); }
    this.separate();
    for (const b of this.buildings) if (!b.dead) this.updateBuilding(b);
    this.updateProjectiles();
    this.updateEffects();
    if (this.units.some((u) => u.dead)) this.units = this.units.filter((u) => !u.dead);
    if (this.buildings.some((b) => b.dead)) { this.buildings = this.buildings.filter((b) => !b.dead); this.updatePower(); }
    if (this.tick % 30 === 0) this.updatePower();
    if (this.tick % 6 === 0) this.updateVision();
    if (this.tick % 240 === 0) this.growOre();
    if (this.tick % 30 === 0) this.checkVictory();
  }

  // Einheiten sanft auseinanderschieben, damit sie nicht übereinander stehen
  separate() {
    const m = this.map;
    for (const u of this.units) {
      if (u.dead) continue;
      const ru = UNITS[u.type].inf ? 4 : UNITS[u.type].big ? 11 : 9;
      let fx = 0, fy = 0;
      this.unitsNear(u.x, u.y, 22, (o) => {
        if (o === u || o.dead) return;
        const ro = UNITS[o.type].inf ? 4 : UNITS[o.type].big ? 11 : 9;
        let dx = u.x - o.x, dy = u.y - o.y;
        const d = Math.hypot(dx, dy), min = ru + ro;
        if (d >= min) return;
        if (d < 0.01) { dx = (u.id % 7) - 3 || 1; dy = (u.id % 5) - 2 || 1; }
        const k = ((min - (d || 0.01)) / min) * 0.6 / (Math.hypot(dx, dy) || 1);
        fx += dx * k; fy += dy * k;
      });
      if (!fx && !fy) continue;
      const nx = u.x + fx, ny = u.y + fy;
      const tx = Math.floor(nx / TILE), ty = Math.floor(ny / TILE);
      if (m.inside(tx, ty) && m.passable(tx, ty)) { u.x = nx; u.y = ny; }
    }
  }

  rebuildBuckets() {
    for (const b of this.buckets) b.length = 0;
    const s = this.bucketSize * TILE;
    for (const u of this.units) {
      const bx = Math.min(this.bw - 1, Math.max(0, Math.floor(u.x / s))), by = Math.min(this.bh - 1, Math.max(0, Math.floor(u.y / s)));
      this.buckets[by * this.bw + bx].push(u);
    }
  }
  unitsNear(x, y, r, fn) {
    const s = this.bucketSize * TILE;
    const x0 = Math.max(0, Math.floor((x - r) / s)), x1 = Math.min(this.bw - 1, Math.floor((x + r) / s));
    const y0 = Math.max(0, Math.floor((y - r) / s)), y1 = Math.min(this.bh - 1, Math.floor((y + r) / s));
    for (let by = y0; by <= y1; by++) for (let bx = x0; bx <= x1; bx++) for (const u of this.buckets[by * this.bw + bx]) fn(u);
  }

  findTarget(owner, x, y, range, preferArmed) {
    let best = null, bestScore = Infinity;
    this.unitsNear(x, y, range, (u) => {
      if (u.dead || !this.enemies(owner, u.owner)) return;
      const d = Math.hypot(u.x - x, u.y - y);
      if (d > range) return;
      const score = d - (preferArmed && UNITS[u.type].weapon ? 40 : 0);
      if (score < bestScore) { bestScore = score; best = u; }
    });
    if (best) return best;
    for (const b of this.buildings) {
      if (b.dead || !this.enemies(owner, b.owner)) continue;
      const d = this.distTo(x, y, b);
      if (d <= range) { const sc = d + (BUILDINGS[b.type].defense ? -30 : 20); if (sc < bestScore) { bestScore = sc; best = b; } }
    }
    return best;
  }

  requestPath(u, tx, ty) {
    if (this.pathBudget <= 0) return false;
    this.pathBudget--;
    const [sx, sy] = this.tileOf(u);
    u.path = this.map.findPath(sx, sy, tx, ty, true) || [];
    u.needPath = false;
    return true;
  }

  // Bewegung entlang des Pfads; gibt true zurück, wenn Ziel erreicht
  moveAlong(u, gx, gy) {
    const d = UNITS[u.type];
    if (u.needPath || !u.path) {
      if (!this.requestPath(u, Math.floor(gx / TILE), Math.floor(gy / TILE))) return false;
    }
    let wx, wy;
    if (u.path.length > 1) { wx = (u.path[0][0] + 0.5) * TILE; wy = (u.path[0][1] + 0.5) * TILE; }
    else if (u.path.length === 1) {
      const last = u.path[0];
      const lt = Math.floor(gx / TILE) === last[0] && Math.floor(gy / TILE) === last[1];
      wx = lt ? gx : (last[0] + 0.5) * TILE; wy = lt ? gy : (last[1] + 0.5) * TILE;
    } else { return true; }
    // nächste Kachel inzwischen blockiert? -> neu planen
    if (u.path.length && !this.map.passable(u.path[0][0], u.path[0][1])) {
      if (u.path.length === 1) { u.path = []; return true; }
      u.needPath = true; return false;
    }
    const dx = wx - u.x, dy = wy - u.y, dist = Math.hypot(dx, dy);
    const spd = d.speed * (this.opts.speed || 1);
    if (dist < spd + 0.5) {
      u.x = wx; u.y = wy; u.path.shift();
      return u.path.length === 0;
    }
    const want = Math.atan2(dy, dx);
    if (d.inf) { u.angle = want; }
    else {
      const diff = angDiff(u.angle, want);
      const rot = 0.12 * (d.big ? 0.7 : 1);
      if (Math.abs(diff) > rot) { u.angle += Math.sign(diff) * rot; if (Math.abs(diff) > 1.0) return false; }
      else u.angle = want;
    }
    u.x += (dx / dist) * spd; u.y += (dy / dist) * spd;
    u.moving = true;
    return false;
  }

  updateUnit(u) {
    const d = UNITS[u.type];
    u.moving = false;
    if (u.cooldown > 0) u.cooldown--;
    if (u.flash > 0) u.flash--;
    if (u.recoil > 0) u.recoil -= 0.25;
    if (d.selfHeal && u.hp < u.maxHp * 0.5 && this.tick % 15 === 0) u.hp = Math.min(u.maxHp * 0.5, u.hp + u.maxHp * 0.01);
    if (d.harvester) { this.updateHarvester(u); return; }
    const o = u.order;
    const w = d.weapon && WEAPONS[d.weapon];

    if (o.type === 'idle' || (o.type === 'move' && o.amove)) {
      if (w && ++u.scan % 12 === 0) {
        const t = this.findTarget(u.owner, u.x, u.y, (Math.max(w.range, d.sight * 0.9)) * TILE, true);
        if (t) {
          const resume = o.type === 'move' ? { ...o } : null;
          u.order = { type: 'attack', target: t.id, auto: true, homeX: u.x, homeY: u.y, resume };
          u.path = null; u.needPath = true;
          return;
        }
      }
      if (o.type === 'idle') return;
    }

    if (o.type === 'move') {
      if (this.moveAlong(u, o.x, o.y)) { u.order = { type: 'idle' }; u.path = null; }
      this.checkStuck(u);
      return;
    }

    if (o.type === 'attack') {
      const t = this.byId.get(o.target);
      if (!t || t.dead || (!o.forced && !this.isVisibleTo(u.owner, t))) {
        if (o.resume) { u.order = o.resume; u.needPath = true; u.path = null; }
        else u.order = { type: 'idle' };
        return;
      }
      const [tx, ty] = this.center(t);
      const dist = this.distTo(u.x, u.y, t);
      const range = w.range * TILE;
      if (o.auto && Math.hypot(u.x - o.homeX, u.y - o.homeY) > 9 * TILE && dist > range) {
        u.order = o.resume || { type: 'move', x: o.homeX, y: o.homeY };
        u.needPath = true; u.path = null; return;
      }
      if (dist <= range && !(w.minRange && dist < w.minRange * TILE)) {
        u.path = null;
        const want = Math.atan2(ty - u.y, tx - u.x);
        let aimed;
        if (d.turret) {
          const diff = angDiff(u.tAngle, want);
          u.tAngle += Math.abs(diff) < 0.15 ? diff : Math.sign(diff) * 0.15;
          aimed = Math.abs(diff) < 0.2;
        } else if (d.inf) { u.angle = want; aimed = true; }
        else {
          const diff = angDiff(u.angle, want);
          u.angle += Math.abs(diff) < 0.1 ? diff : Math.sign(diff) * 0.1;
          aimed = Math.abs(diff) < 0.2;
        }
        if (aimed && u.cooldown <= 0) this.fire(u, t, w);
      } else {
        if (!u.path || this.tick % 45 === u.id % 45) u.needPath = true;
        this.moveAlong(u, tx, ty);
        this.checkStuck(u);
      }
      return;
    }
  }

  checkStuck(u) {
    if (this.tick % 30 !== u.id % 30) return;
    const moved = Math.hypot(u.x - u.lastX, u.y - u.lastY);
    u.lastX = u.x; u.lastY = u.y;
    if (moved < 4 && u.order.type !== 'idle') {
      u.stuck++;
      u.needPath = true;
      if (u.stuck > 5 && u.order.type === 'move') { u.order = { type: 'idle' }; u.path = null; u.stuck = 0; }
    } else u.stuck = 0;
  }

  // ---------- Sammler ----------
  findOre(u, nx, ny) {
    const m = this.map;
    const [ux, uy] = nx != null ? [nx, ny] : this.tileOf(u);
    let best = null, bd = Infinity;
    const R = 30;
    for (let y = Math.max(1, uy - R); y < Math.min(m.h - 1, uy + R); y++) for (let x = Math.max(1, ux - R); x < Math.min(m.w - 1, ux + R); x++) {
      const i = m.idx(x, y);
      if (!m.ore[i] || m.bld[i] >= 0 || !m.terrainOk(x, y)) continue;
      let dd = Math.hypot(x - ux, y - uy);
      if (this.harvestClaims && this.harvestClaims.get(i) && this.harvestClaims.get(i) !== u.id) dd += 4;
      if (dd < bd) { bd = dd; best = [x, y]; }
    }
    return best;
  }

  updateHarvester(u) {
    const o = u.order;
    if (!this.harvestClaims) this.harvestClaims = new Map();
    if (o.type === 'move') {
      if (this.moveAlong(u, o.x, o.y)) { u.order = { type: 'idle' }; u.path = null; }
      this.checkStuck(u); return;
    }
    if (o.type !== 'harvest') return;
    const m = this.map;
    if (!u.hstate) u.hstate = u.cargo >= HARVEST_CAP ? 'return' : 'seek';
    if (u.hstate === 'seek') {
      if (this.tick % 10 !== u.id % 10) return;
      const t = this.findOre(u, o.tx, o.ty);
      o.tx = undefined; o.ty = undefined;
      if (!t) { if (u.cargo > 0) u.hstate = 'return'; return; }
      u.oreTile = t; this.harvestClaims.set(m.idx(t[0], t[1]), u.id);
      u.hstate = 'goto'; u.path = null; u.needPath = true;
    }
    if (u.hstate === 'goto') {
      if (!u.oreTile) { u.hstate = 'seek'; return; }
      const [tx, ty] = u.oreTile;
      if (!m.ore[m.idx(tx, ty)]) { u.hstate = 'seek'; return; }
      if (this.moveAlong(u, (tx + 0.5) * TILE, (ty + 0.5) * TILE)) { u.hstate = 'mine'; u.mineT = 0; }
      this.checkStuck(u);
      if (u.stuck > 3) { u.hstate = 'seek'; u.stuck = 0; }
      return;
    }
    if (u.hstate === 'mine') {
      const [tx, ty] = this.tileOf(u);
      const i = m.idx(tx, ty);
      u.mining = true;
      if (++u.mineT % 9 === 0) {
        if (m.ore[i] > 0) { m.ore[i]--; u.cargo++; this.oreDirty = true; }
        if (u.cargo >= HARVEST_CAP) { u.mining = false; u.hstate = 'return'; this.harvestClaims.delete(i); }
        else if (!m.ore[i]) { u.mining = false; this.harvestClaims.delete(i); const t = this.findOre(u); if (t && Math.hypot(t[0] - tx, t[1] - ty) < 5) { u.oreTile = t; u.hstate = 'goto'; u.needPath = true; } else u.hstate = u.cargo > 0 ? 'return' : 'seek'; }
      }
      return;
    }
    u.mining = false;
    if (u.hstate === 'return') {
      const refs = this.buildings.filter((b) => b.owner === u.owner && b.type === 'refinery' && !b.dead);
      if (!refs.length) return;
      let ref = refs[0], bd = Infinity;
      for (const r of refs) { const dd = this.distTo(u.x, u.y, r); if (dd < bd) { bd = dd; ref = r; } }
      u.dock = ref.id;
      const dx = (ref.tx + 1.5) * TILE, dy = (ref.ty + ref.h + 0.5) * TILE;
      if (this.moveAlong(u, dx, dy) || Math.hypot(u.x - dx, u.y - dy) < 6) { u.hstate = 'unload'; u.path = null; }
      this.checkStuck(u);
      return;
    }
    if (u.hstate === 'unload') {
      const ref = this.byId.get(u.dock);
      if (!ref || ref.dead) { u.hstate = 'return'; return; }
      u.angle = -Math.PI / 2;
      if (this.tick % 3 === 0 && u.cargo > 0) {
        u.cargo--;
        this.players[u.owner].money += ORE_PER_LOAD * (this.players[u.owner].ai && this.opts.difficulty === 'hard' ? 1.2 : 1);
        ref.unloading = 6;
      }
      if (u.cargo <= 0) { u.hstate = 'seek'; }
    }
  }

  growOre() {
    const m = this.map;
    for (let k = 0; k < 40; k++) {
      const i = (Math.random() * m.w * m.h) | 0;
      if (m.ore[i] > 0 && m.ore[i] < 18) m.ore[i]++;
      else if (m.ore[i] > 6) {
        const n = i + [1, -1, m.w, -m.w][(Math.random() * 4) | 0];
        const x = n % m.w, y = (n / m.w) | 0;
        if (m.terrainOk(x, y) && m.bld[n] < 0 && !m.ore[n]) m.ore[n] = 2;
      }
    }
    this.oreDirty = true;
  }

  // ---------- Gebäude ----------
  updateBuilding(b) {
    const d = BUILDINGS[b.type], p = this.players[b.owner];
    if (b.flash > 0) b.flash--;
    if (b.unloading > 0) b.unloading--;
    if (b.repairing && this.tick % 6 === 0) {
      const amt = b.maxHp * 0.01, cost = (d.cost || 1000) * 0.01 * 0.5;
      if (b.hp >= b.maxHp) b.repairing = false;
      else if (p.money >= cost) { p.money -= cost; b.hp = Math.min(b.maxHp, b.hp + amt); }
    }
    if (d.repairs && this.tick % 8 === 0 && !(d.power < 0 && p.low)) {
      b.fixing = false;
      for (const u of this.units) {
        if (u.owner !== b.owner || u.dead || UNITS[u.type].inf || u.hp >= u.maxHp || this.distTo(u.x, u.y, b) > TILE * 1.2) continue;
        const cost = UNITS[u.type].cost * 0.01 * 0.5;
        if (p.money < cost) break;
        p.money -= cost; u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.02); b.fixing = true;
        if (this.tick % 32 === 0) this.effects.push({ kind: 'spark', x: u.x + (Math.random() - 0.5) * 10, y: u.y - 4, t: 0, life: 8 });
      }
    }
    if (d.weapon) {
      if (b.cooldown > 0) b.cooldown--;
      if (d.power < 0 && p.low) return;
      const w = WEAPONS[d.weapon];
      const [cx, cy] = this.center(b);
      let t = b.target && this.byId.get(b.target);
      if (!t || t.dead || this.distTo(cx, cy, t) > w.range * TILE) {
        t = this.tick % 10 === b.id % 10 ? this.findTarget(b.owner, cx, cy, w.range * TILE, true) : null;
        b.target = t ? t.id : null;
      }
      if (t) {
        const [tx, ty] = this.center(t);
        const want = Math.atan2(ty - cy, tx - cx), diff = angDiff(b.angle, want);
        b.angle += Math.abs(diff) < 0.12 ? diff : Math.sign(diff) * 0.12;
        if (Math.abs(diff) < 0.2 && b.cooldown <= 0) this.fire(b, t, w);
      }
    }
  }

  // ---------- Waffen ----------
  fire(src, t, w) {
    src.cooldown = w.rof;
    const [sx0, sy0] = this.center(src);
    const ang = src.kind === 'u' ? (UNITS[src.type].turret ? src.tAngle : src.angle) : src.angle;
    const coil = src.kind === 'b' && w.proj === 'zap';
    const len = coil ? 0 : src.kind === 'u' ? (UNITS[src.type].inf ? 6 : UNITS[src.type].big ? 16 : 13) : 12;
    const sx = sx0 + Math.cos(ang) * len, sy = sy0 + Math.sin(ang) * len - (coil ? 18 : src.kind === 'b' && src.h > 1 && src.w === 1 ? 14 : 0);
    const [tx, ty] = this.center(t);
    src.flash = 3; src.recoil = 2;
    this.emit('shot', { snd: w.snd, ra: w.ra, x: sx, y: sy, owner: src.owner });
    if (w.proj === 'tracer') {
      const jx = (Math.random() - 0.5) * 8, jy = (Math.random() - 0.5) * 8;
      this.effects.push({ kind: 'tracer', x: sx, y: sy, x2: tx + jx, y2: ty + jy, t: 0, life: 4 });
      this.effects.push({ kind: 'spark', x: tx + jx, y: ty + jy, t: 0, life: 6 });
      this.damage(t, w, src.owner);
      return;
    }
    if (w.proj === 'zap' || w.proj === 'flame') {
      this.effects.push({ kind: w.proj, x: sx, y: sy, x2: tx, y2: ty, t: 0, life: w.proj === 'zap' ? 12 : 14, seed: (Math.random() * 1e4) | 0 });
      if (w.splash) this.impact({ x: tx, y: ty, w, owner: src.owner }, t);
      else this.damage(t, w, src.owner);
      return;
    }
    const mkp = (delay, off) => ({
      kind: w.proj, x: sx + off, y: sy + off, sx: sx + off, sy: sy + off, tx, ty, target: w.proj === 'arc' ? null : t.id,
      speed: w.speed, w, owner: src.owner, t: -delay, total: Math.max(1, Math.hypot(tx - sx, ty - sy) / w.speed),
    });
    this.projectiles.push(mkp(0, 0));
    if (w.twin) this.projectiles.push(mkp(6, 3));
  }

  updateProjectiles() {
    for (const p of this.projectiles) {
      if (++p.t <= 0) continue;
      const tgt = p.target != null ? this.byId.get(p.target) : null;
      if (tgt && !tgt.dead) { const c = this.center(tgt); p.tx = c[0]; p.ty = c[1]; }
      if (p.kind === 'arc') {
        const f = Math.min(1, p.t / p.total);
        p.x = p.sx + (p.tx - p.sx) * f; p.y = p.sy + (p.ty - p.sy) * f;
        p.z = Math.sin(f * Math.PI) * Math.min(60, p.total * 2.2);
        if (f >= 1) this.impact(p);
      } else {
        const dx = p.tx - p.x, dy = p.ty - p.y, d = Math.hypot(dx, dy);
        if (p.kind === 'rocket' && p.t % 2 === 0) this.effects.push({ kind: 'smoke', x: p.x, y: p.y, t: 0, life: 18 });
        if (d <= p.speed) { p.x = p.tx; p.y = p.ty; this.impact(p, tgt); }
        else { p.x += (dx / d) * p.speed; p.y += (dy / d) * p.speed; p.ang = Math.atan2(dy, dx); }
      }
    }
    this.projectiles = this.projectiles.filter((p) => !p.done);
  }

  impact(p, tgt) {
    p.done = true;
    const w = p.w;
    if (w.boom === 'fire') this.effects.push({ kind: 'fire', x: p.x, y: p.y, t: 0, life: 30 });
    else this.effects.push({ kind: 'boom', x: p.x, y: p.y, t: 0, life: w.splash ? 22 : 14, size: w.splash ? (w.splash < 1 ? 1.2 : 1.6) : 0.8 });
    this.emit('impact', { x: p.x, y: p.y, big: !!w.splash && !w.boom });
    if (w.splash) {
      const r = w.splash * TILE;
      this.unitsNear(p.x, p.y, r, (u) => {
        if (u.dead || !this.enemies(p.owner, u.owner)) return;
        const d = Math.hypot(u.x - p.x, u.y - p.y);
        if (d <= r) this.damage(u, w, p.owner, 1 - (d / r) * 0.6);
      });
      for (const b of this.buildings) if (!b.dead && this.enemies(p.owner, b.owner) && this.distTo(p.x, p.y, b) <= r * 0.5) this.damage(b, w, p.owner);
      const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
      if (!w.boom && w.splash >= 1 && this.map.inside(tx, ty) && this.decals.length < 400) this.decals.push({ x: p.x, y: p.y, r: 6 + Math.random() * 4 });
    } else if (tgt && !tgt.dead) this.damage(tgt, w, p.owner);
  }

  damage(e, w, attacker, mult = 1) {
    if (e.dead) return;
    const armor = e.kind === 'b' ? 'building' : UNITS[e.type].armor;
    const dmg = w.dmg * WARHEADS[w.wh][ARMOR[armor]] * mult * (0.9 + Math.random() * 0.2);
    e.hp -= dmg;
    e.hitT = this.tick;
    const victim = this.players[e.owner];
    if (!victim.ai || true) {
      if (this.tick - victim.lastAttackNotice > 30 * 20 && e.kind === 'b') { victim.lastAttackNotice = this.tick; this.emit('attacked', { owner: e.owner, x: this.center(e)[0], y: this.center(e)[1] }); }
    }
    // Vergeltung: untätige Einheiten schlagen zurück
    if (e.kind === 'u' && e.order.type === 'idle' && UNITS[e.type].weapon && attacker != null) {
      const src = this.findTarget(e.owner, e.x, e.y, 10 * TILE, true);
      if (src) { e.order = { type: 'attack', target: src.id, auto: true, homeX: e.x, homeY: e.y }; e.needPath = true; }
    }
    if (victim.ai) victim.underAttack = { tick: this.tick, x: this.center(e)[0], y: this.center(e)[1] };
    if (e.hp <= 0) {
      if (attacker != null) this.players[attacker].kills++;
      victim.lost++;
      if (e.kind === 'u') this.killUnit(e); else this.removeBuilding(e, true);
    }
  }

  killUnit(u) {
    u.dead = true;
    this.byId.delete(u.id);
    this.players[u.owner].counts[u.type]--;
    const inf = UNITS[u.type].inf;
    this.effects.push({ kind: inf ? 'blood' : 'boom', x: u.x, y: u.y, t: 0, life: inf ? 40 : 26, size: inf ? 0.5 : 1.3, utype: u.type, color: this.players[u.owner].color });
    if (!inf) this.decals.push({ x: u.x, y: u.y, r: 9, wreck: true });
    this.emit('death', { x: u.x, y: u.y, inf, owner: u.owner });
  }

  removeBuilding(b, destroyed) {
    b.dead = true;
    this.byId.delete(b.id);
    this.players[b.owner].counts[b.type]--;
    for (let y = b.ty; y < b.ty + b.h; y++) for (let x = b.tx; x < b.tx + b.w; x++) this.map.bld[this.map.idx(x, y)] = -1;
    const [cx, cy] = this.center(b);
    if (destroyed) {
      for (let i = 0; i < b.w * b.h + 2; i++) {
        this.effects.push({ kind: 'boom', x: b.tx * TILE + Math.random() * b.w * TILE, y: b.ty * TILE + Math.random() * b.h * TILE, t: -i * 3, life: 26, size: 1.4 });
      }
      for (let y = b.ty; y < b.ty + b.h; y++) for (let x = b.tx; x < b.tx + b.w; x++) this.decals.push({ x: (x + 0.5) * TILE, y: (y + 0.5) * TILE, r: 11, rubble: true });
      this.emit('bdeath', { x: cx, y: cy, owner: b.owner });
      // Überlebende Infanterie
      const n = Math.min(3, Math.floor(b.w * b.h / 3));
      for (let i = 0; i < n; i++) if (Math.random() < 0.6) {
        const pos = this.exitTile(b); if (pos) this.addUnit('rifle', b.owner, pos[0] + (Math.random() - 0.5) * 12, pos[1]);
      }
    }
    // Produktion stoppen, falls letzte Produktionsstätte weg ist
    const p = this.players[b.owner];
    for (const tab of ['inf', 'veh']) {
      const from = tab === 'inf' ? 'barracks' : 'factory';
      if (b.type === from && !this.has(b.owner, from)) { for (const it of p.queues[tab]) p.money += it.spent; p.queues[tab] = []; }
    }
  }

  updateEffects() {
    for (const e of this.effects) e.t++;
    this.effects = this.effects.filter((e) => e.t < e.life);
  }

  // ---------- Sicht ----------
  updateVision(force) {
    const m = this.map, vis = this.vis, W = m.w;
    for (let i = 0; i < vis.length; i++) if (vis[i] === 2) vis[i] = 1;
    const stamp = (cx, cy, r) => {
      const r2 = r * r;
      for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(m.h - 1, cy + r); y++)
        for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(W - 1, cx + r); x++)
          if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r2) vis[y * W + x] = 2;
    };
    const team = this.players[0].team;
    for (const u of this.units) if (this.players[u.owner].team === team) stamp(u.x / TILE, u.y / TILE, UNITS[u.type].sight);
    for (const b of this.buildings) if (this.players[b.owner].team === team) stamp(b.tx + b.w / 2, b.ty + b.h / 2, BUILDINGS[b.type].sight + b.w / 2);
    if (this.opts.reveal) vis.fill(2);
  }
  visibleTile(x, y) { return this.map.inside(x, y) && this.vis[y * this.map.w + x] === 2; }
  isVisibleTo(owner, e) {
    if (this.players[owner].ai) return true;
    if (e.kind === 'u') return this.visibleTile(Math.floor(e.x / TILE), Math.floor(e.y / TILE));
    for (let y = e.ty; y < e.ty + e.h; y++) for (let x = e.tx; x < e.tx + e.w; x++) if (this.vis[y * this.map.w + x] > 0) return true;
    return false;
  }

  // ---------- Sieg ----------
  checkVictory() {
    for (const p of this.players) {
      if (!p.alive) continue;
      const hasB = this.buildings.some((b) => b.owner === p.id);
      const hasU = this.units.some((u) => u.owner === p.id && !UNITS[u.type].harvester);
      if (!hasB && !hasU) {
        p.alive = false;
        for (const u of this.units) if (u.owner === p.id) this.killUnit(u);
        this.emit('eliminated', { owner: p.id });
      }
    }
    if (this.over) return;
    if (!this.players[0].alive) { this.over = 'lose'; this.emit('gameover', { win: false }); }
    else if (!this.players.some((p) => p.alive && this.enemies(0, p.id))) { this.over = 'win'; this.emit('gameover', { win: true }); }
  }
}

function angDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
