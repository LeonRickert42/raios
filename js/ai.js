'use strict';
// Bot-KI: Basisbau, Wirtschaft, Armee, Angriffswellen, Verteidigung
class BotAI {
  constructor(game, pid) {
    this.g = game; this.pid = pid;
    const diff = game.opts.difficulty;
    this.think = diff === 'easy' ? 45 : diff === 'hard' ? 15 : 25;
    this.waveBase = diff === 'easy' ? 7 : diff === 'hard' ? 5 : 6;
    this.wave = 0;
    this.nextAttack = (diff === 'easy' ? 7 : diff === 'hard' ? 3 : 5) * 60 * TICKS_PER_SEC;
    this.order = ['power', 'refinery', 'barracks', 'power', 'factory', 'refinery', 'power', 'pillbox', 'radar', 'apower', 'turret', 'pillbox', 'depot', 'tech', 'apower', 'turret', 'tesla', 'refinery', 'factory', 'apower', 'tesla', 'turret'];
    this.offset = (Math.random() * this.think) | 0;
  }

  get p() { return this.g.players[this.pid]; }
  my(type) { return this.g.buildings.filter((b) => b.owner === this.pid && (!type || b.type === type)); }
  army() { return this.g.units.filter((u) => u.owner === this.pid && !UNITS[u.type].harvester); }

  update() {
    const g = this.g, p = this.p;
    if (!p.alive || (g.tick + this.offset) % this.think) return;
    this.base();
    this.placeReady();
    this.units();
    this.defend();
    this.attack();
    this.repair();
  }

  base() {
    const g = this.g, p = this.p;
    if (p.queues.base || p.ready.base || !g.has(this.pid, 'hq')) return;
    let next = null;
    if (p.prod - p.use < 20 && (p.counts.power || 0) + (p.counts.apower || 0) < 12) next = g.reqMet(this.pid, BUILDINGS.apower) && p.money > 600 ? 'apower' : 'power';
    if (!next) {
      const have = {};
      for (const t of this.order) {
        have[t] = (have[t] || 0) + 1;
        if ((p.counts[t] || 0) < have[t]) { if (g.reqMet(this.pid, BUILDINGS[t])) next = t; break; }
      }
    }
    if (!next && p.money > 2500) next = ['turret', 'apower', 'factory', 'barracks', 'tesla'][(Math.random() * 5) | 0];
    if (next && !g.reqMet(this.pid, BUILDINGS[next])) next = null;
    if (!next) return;
    const tab = BUILDINGS[next].defense ? 'def' : 'base';
    if (tab === 'def') { if (!p.queues.def && !p.ready.def) g.queue(this.pid, 'def', next); }
    else g.queue(this.pid, 'base', next);
  }

  placeReady() {
    for (const tab of ['base', 'def']) {
      const type = this.p.ready[tab];
      if (!type) continue;
      const spot = this.findSpot(type);
      if (spot) this.g.place(this.pid, tab, spot[0], spot[1]);
      else this.g.cancel(this.pid, tab, type);
    }
  }

  findSpot(type) {
    const g = this.g, d = BUILDINGS[type];
    const hq = this.my('hq')[0] || this.my()[0];
    if (!hq) return null;
    const cx = hq.tx + 1, cy = hq.ty + 1;
    const mapC = [g.map.w / 2, g.map.h / 2];
    let best = null, bs = Infinity;
    for (let r = 2; r < 16; r++) {
      for (let k = 0; k < 24; k++) {
        const a = Math.random() * Math.PI * 2;
        const tx = Math.round(cx + Math.cos(a) * r - d.w / 2), ty = Math.round(cy + Math.sin(a) * r - d.h / 2);
        if (!g.canPlace(this.pid, type, tx, ty)) continue;
        // Abstand zu anderen Gebäuden lassen (Fahrwege)
        let crowd = false;
        for (let y = ty - 1; y <= ty + d.h && !crowd; y++) for (let x = tx - 1; x <= tx + d.w; x++) if (g.map.inside(x, y) && g.map.bld[g.map.idx(x, y)] >= 0) { crowd = true; break; }
        if (crowd && !d.defense) continue;
        let score = r;
        if (d.defense) score = -Math.hypot(tx - cx, ty - cy) + Math.hypot(tx - mapC[0], ty - mapC[1]) * 0.8;
        if (type === 'refinery') { const o = g.findOre({ x: (tx + 1) * TILE, y: (ty + 1) * TILE }); score = o ? Math.hypot(o[0] - tx, o[1] - ty) : 99; }
        if (score < bs) { bs = score; best = [tx, ty]; }
      }
      if (best && r > 4) break;
    }
    return best;
  }

  units() {
    const g = this.g, p = this.p;
    const refs = p.counts.refinery || 0, harv = p.counts.harvester || 0;
    if (g.has(this.pid, 'factory') && harv < Math.min(refs * 2, 4) && !p.queues.veh.some((q) => q.type === 'harvester')) {
      if (p.money > 1000 || harv === 0) g.queue(this.pid, 'veh', 'harvester');
    }
    const reserve = p.queues.base ? 300 : 0;
    if (g.has(this.pid, 'barracks') && p.queues.inf.length < 2 && p.money > 150 + reserve) {
      const inf = ['rifle', 'rifle', 'grenadier', 'rocketeer', 'rocketeer'];
      if (g.has(this.pid, 'radar')) inf.push('flamer');
      g.queue(this.pid, 'inf', inf[(Math.random() * inf.length) | 0]);
    }
    if (g.has(this.pid, 'factory') && p.queues.veh.length < 2 && p.money > 900 + reserve) {
      const opts = ['tank', 'tank', 'ltank', 'scout'];
      if (g.has(this.pid, 'radar')) opts.push('heavy', 'heavy', 'artillery');
      if (g.has(this.pid, 'tech')) opts.push('mammoth', 'mammoth');
      g.queue(this.pid, 'veh', opts[(Math.random() * opts.length) | 0]);
    }
    // Sammelpunkt vor der Basis
    const hq = this.my('hq')[0];
    if (hq && !p.rally) {
      const dx = Math.sign(g.map.w / 2 - hq.tx), dy = Math.sign(g.map.h / 2 - hq.ty);
      p.rally = [(hq.tx + 1.5 + dx * 6) * TILE, (hq.ty + 1.5 + dy * 6) * TILE];
    }
  }

  defend() {
    const g = this.g, p = this.p;
    const ua = p.underAttack;
    if (!ua || g.tick - ua.tick > 90) return;
    const enemy = g.findTarget(this.pid, ua.x, ua.y, 9 * TILE, true);
    if (!enemy) return;
    const idle = this.army().filter((u) => (u.order.type === 'idle' || u.order.rally) && Math.hypot(u.x - ua.x, u.y - ua.y) < 22 * TILE);
    if (idle.length) g.orderAttack(idle, enemy);
  }

  attack() {
    const g = this.g;
    if (g.tick < this.nextAttack) return;
    const army = this.army().filter((u) => u.order.type === 'idle' || (u.order.type === 'move' && !u.order.amove));
    const need = this.waveBase + this.wave * 2;
    if (army.length < need) return;
    // Ziel: nächstgelegenes feindliches Gebäude (Spieler bevorzugt)
    let target = null, bd = Infinity;
    const [ax, ay] = [army.reduce((s, u) => s + u.x, 0) / army.length, army.reduce((s, u) => s + u.y, 0) / army.length];
    for (const b of g.buildings) {
      if (!g.enemies(this.pid, b.owner)) continue;
      const d = Math.hypot((b.tx + 1) * TILE - ax, (b.ty + 1) * TILE - ay) * (b.owner === 0 ? 0.7 : 1);
      if (d < bd) { bd = d; target = b; }
    }
    if (!target) {
      const u = g.units.find((x) => g.enemies(this.pid, x.owner));
      if (!u) return;
      g.orderMove(army, u.x, u.y, true);
    } else {
      const [cx, cy] = g.center(target);
      g.orderMove(army, cx, cy, true);
    }
    this.wave++;
    this.nextAttack = g.tick + (60 + Math.random() * 60) * TICKS_PER_SEC * (g.opts.difficulty === 'hard' ? 0.6 : g.opts.difficulty === 'easy' ? 1.4 : 1);
  }

  repair() {
    for (const b of this.my()) if (b.hp < b.maxHp * 0.6 && this.p.money > 400) b.repairing = true;
  }
}
