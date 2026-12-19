'use strict';
// Audio: synthetische Effekte + Sprachansagen
const Audio2 = (() => {
  let ac = null, out = null, noise = null, last = {};
  const settings = { sfx: true, voice: true };
  function unlock() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = new AC(); out = ac.createGain(); out.gain.value = 0.5; out.connect(ac.destination);
      noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const s = ac.createBufferSource(); s.buffer = ac.createBuffer(1, 1, 22050); s.connect(out); s.start(0);
    }
    if (ac.state !== 'running') ac.resume();
  }
  function nz(t, dur, vol, f, type = 'lowpass', q = 1) {
    const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(out); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }
  function tone(t, f0, f1, dur, vol, type = 'square') {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
  }
  const S = {
    mg: (t, v) => { for (let i = 0; i < 3; i++) nz(t + i * 0.06, 0.05, 0.25 * v, 2500, 'bandpass', 2); },
    rocket: (t, v) => { nz(t, 0.35, 0.3 * v, 900, 'bandpass', 1); tone(t, 300, 900, 0.3, 0.05 * v, 'sawtooth'); },
    cannon: (t, v) => { nz(t, 0.25, 0.6 * v, 600); tone(t, 140, 50, 0.2, 0.25 * v, 'triangle'); },
    arty: (t, v) => { nz(t, 0.5, 0.7 * v, 400); tone(t, 90, 35, 0.4, 0.3 * v, 'triangle'); },
    boom: (t, v) => { nz(t, 0.6, 0.8 * v, 350); tone(t, 80, 30, 0.5, 0.3 * v, 'sine'); },
    bigboom: (t, v) => { nz(t, 1.4, 1 * v, 250); tone(t, 60, 20, 1.2, 0.4 * v, 'sine'); },
    death: (t, v) => tone(t, 500, 200, 0.15, 0.06 * v, 'triangle'),
    click: (t) => tone(t, 900, 700, 0.05, 0.08, 'square'),
    ack: (t) => { tone(t, 600, 0, 0.06, 0.07, 'square'); tone(t + 0.07, 900, 0, 0.08, 0.07, 'square'); },
    deny: (t) => tone(t, 200, 150, 0.2, 0.1, 'square'),
    place: (t) => { nz(t, 0.3, 0.4, 500); tone(t, 200, 100, 0.2, 0.15, 'triangle'); },
    ready: (t) => { [523, 659, 784].forEach((f, i) => tone(t + i * 0.08, f, 0, 0.12, 0.08, 'square')); },
    alert: (t) => { for (let i = 0; i < 3; i++) tone(t + i * 0.22, 880, 660, 0.18, 0.1, 'sawtooth'); },
    money: (t) => tone(t, 1500, 1800, 0.04, 0.03, 'square'),
    zap: (t, v) => { tone(t, 1800, 120, 0.5, 0.12 * v, 'sawtooth'); nz(t, 0.5, 0.35 * v, 3000, 'highpass', 1); },
    flame: (t, v) => nz(t, 0.5, 0.45 * v, 700, 'bandpass', 0.7),
  };
  let voices = null;
  function say(text) {
    if (!settings.voice || !window.speechSynthesis) return;
    try {
      if (!voices) voices = speechSynthesis.getVoices();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'de-DE'; u.rate = 1.1; u.pitch = 0.8; u.volume = 0.9;
      const v = voices.find((x) => x.lang && x.lang.startsWith('de'));
      if (v) u.voice = v;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    } catch { /* ignore */ }
  }
  // Original-Sounds (falls importiert)
  const RA_SFX = {
    boom: ['kaboom12', 'kaboom25', 'kaboom15'], bigboom: ['kaboom22', 'kaboom30'], death: ['dedman1', 'dedman2', 'dedman3', 'dedman4', 'dedman5', 'dedman6'],
    click: ['ramenu1'], deny: ['scold1'], place: ['placbldg'], money: ['cashturn'], ready: [], alert: [],
    mg: ['gun11'], rocket: ['missile6'], cannon: ['cannon1'], arty: ['tank5'], zap: ['tesla1'], flame: ['firebl3'],
  };
  const ACK = ['ackno', 'affirm1', 'roger', 'ugotit', 'noprob', 'overout', 'ritaway', 'yessir1'];
  let evaSrc = null, evaLast = {}, ackT = 0;
  const raOn = () => typeof RAA !== 'undefined' && RAA.ready;
  function sample(n, vol = 1, rate = 1) {
    if (!ac || ac.state !== 'running') return null;
    const buf = RAA.audioBuffer(ac, n); if (!buf) return null;
    const s = ac.createBufferSource(), g = ac.createGain();
    s.buffer = buf; s.playbackRate.value = rate; g.gain.value = vol * 1.6;
    s.connect(g); g.connect(out); s.start();
    return s;
  }
  const pick = (a) => a[(Math.random() * a.length) | 0];
  return {
    settings, unlock, say,
    get original() { return raOn(); },
    play(name, vol = 1, raName) {
      if (!ac || ac.state !== 'running' || !settings.sfx || vol < 0.03) return;
      const now = ac.currentTime;
      const key = raName || name;
      if (last[key] && now - last[key] < 0.05) return;
      last[key] = now;
      if (raOn()) {
        if (name === 'ack') { this.ack(); return; }
        const list = raName ? [raName] : RA_SFX[name];
        if (list) { if (list.length) sample(pick(list), Math.min(1, vol)); return; }
      }
      S[name] && S[name](now + 0.01, Math.min(1, vol));
    },
    // Einheiten-Bestätigung (Original-Stimmen)
    ack() {
      if (!ac || !settings.voice) return;
      const now = ac.currentTime;
      if (now - ackT < 0.9) return;
      const v = (Math.random() * 4) | 0;
      for (let k = 0; k < 6; k++) {
        const n = pick(ACK) + '.v0' + ((v + k) % 4);
        if (RAA.has(n)) { ackT = now; sample(n, 0.9); return; }
      }
      S.ack(now + 0.01, 1);
    },
    // EVA-Ansage: Original-Sprachdatei, sonst Sprachsynthese
    eva(name, text, gap = 4) {
      if (!settings.voice) return;
      if (raOn()) {
        if (!ac) return;
        const now = ac.currentTime;
        if (evaLast[name] && now - evaLast[name] < gap) return;
        if (!RAA.has(name + '.aud')) return;
        evaLast[name] = now;
        if (evaSrc) try { evaSrc.stop(); } catch { /* schon beendet */ }
        evaSrc = sample(name, 1);
        return;
      }
      if (text) say(text);
    },
  };
})();

class UI {
  constructor(app) {
    this.app = app;
    this.selected = []; this.selBuilding = null;
    this.mode = null; // null | 'sell' | 'repair' | 'place' | 'box'
    this.boxSticky = false;
    this.tab = 'base';
    this.placing = null; this.ghost = null;
    this.box = null;
    this.touches = new Map();
    this.lastTap = { t: 0, x: 0, y: 0 };
    this.msgs = [];
    this.bindCanvas();
    this.bindSidebar();
    this.buildTabs();
  }
  get g() { return this.app.game; }
  get r() { return this.app.renderer; }

  // ================= Eingabe Spielfeld =================
  bindCanvas() {
    const cv = document.getElementById('view');
    const pos = (t) => { const rc = cv.getBoundingClientRect(); return [t.clientX - rc.left, t.clientY - rc.top]; };
    const start = (id, x, y) => {
      this.touches.set(id, { x, y, sx: x, sy: y, t: performance.now(), moved: false });
      if (this.touches.size === 1) {
        if (this.mode === 'place') { this.updateGhost(x, y); return; }
        const sticky = this.boxSticky;
        clearTimeout(this.lpTimer);
        if (sticky) { this.box = { x0: x, y0: y, x1: x, y1: y }; return; }
        this.lpTimer = setTimeout(() => {
          const t = this.touches.get(id);
          if (t && !t.moved && this.touches.size === 1) { this.box = { x0: t.x, y0: t.y, x1: t.x, y1: t.y }; navigator.vibrate && navigator.vibrate(10); Audio2.play('click'); }
        }, 380);
      } else {
        clearTimeout(this.lpTimer); this.box = null;
        const [a, b] = [...this.touches.values()];
        this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.r.cam.zoom, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      }
    };
    const move = (id, x, y) => {
      const t = this.touches.get(id);
      if (!t) return;
      const dx = x - t.x, dy = y - t.y;
      t.x = x; t.y = y;
      if (Math.hypot(x - t.sx, y - t.sy) > 10) t.moved = true;
      if (this.touches.size >= 2 && this.pinch) {
        const [a, b] = [...this.touches.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
        const cam = this.r.cam;
        const [wx, wy] = this.r.screenToWorld(this.pinch.cx, this.pinch.cy);
        cam.zoom = Math.max(0.7, Math.min(3.2, this.pinch.zoom * d / this.pinch.d));
        cam.x = wx - cx / cam.zoom; cam.y = wy - cy / cam.zoom;
        this.pinch.cx = cx; this.pinch.cy = cy;
        this.pinch.zoomBase = cam.zoom;
        this.r.clampCam();
        return;
      }
      if (this.mode === 'place') { this.updateGhost(x, y); return; }
      if (this.box) { this.box.x1 = x; this.box.y1 = y; return; }
      if (t.moved) {
        clearTimeout(this.lpTimer);
        this.r.cam.x -= dx / this.r.cam.zoom; this.r.cam.y -= dy / this.r.cam.zoom; this.r.clampCam();
      }
    };
    const end = (id) => {
      const t = this.touches.get(id);
      this.touches.delete(id);
      clearTimeout(this.lpTimer);
      if (this.touches.size === 1 && this.pinch) { this.pinch = null; const o = [...this.touches.values()][0]; o.moved = true; return; }
      if (this.pinch) { this.pinch = null; return; }
      if (!t) return;
      if (this.mode === 'place') { this.tryPlace(); return; }
      if (this.box) { this.finishBox(); return; }
      if (!t.moved) this.tap(t.x, t.y);
    };
    cv.addEventListener('touchstart', (e) => { e.preventDefault(); Audio2.unlock(); for (const t of e.changedTouches) start(t.identifier, ...pos(t)); }, { passive: false });
    cv.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) move(t.identifier, ...pos(t)); }, { passive: false });
    cv.addEventListener('touchend', (e) => { e.preventDefault(); for (const t of e.changedTouches) end(t.identifier); }, { passive: false });
    cv.addEventListener('touchcancel', (e) => { for (const t of e.changedTouches) { this.touches.delete(t.identifier); } this.box = null; this.pinch = null; });
    // Maus: links ziehen = Auswahlrahmen, rechts = Befehl, mittlere/rechte Maustaste ziehen = scrollen, Rad = Zoom
    let mdown = null;
    cv.addEventListener('mousedown', (e) => {
      Audio2.unlock();
      const [x, y] = pos(e);
      mdown = { x, y, sx: x, sy: y, b: e.button, moved: false };
      if (this.mode === 'place') this.updateGhost(x, y);
      else if (e.button === 0) this.box = { x0: x, y0: y, x1: x, y1: y };
    });
    addEventListener('mousemove', (e) => {
      const [x, y] = pos(e);
      if (this.mode === 'place') this.updateGhost(x, y);
      if (!mdown) return;
      if (Math.hypot(x - mdown.sx, y - mdown.sy) > 6) mdown.moved = true;
      if (mdown.b !== 0) { this.r.cam.x -= (x - mdown.x) / this.r.cam.zoom; this.r.cam.y -= (y - mdown.y) / this.r.cam.zoom; this.r.clampCam(); }
      else if (this.box) { this.box.x1 = x; this.box.y1 = y; }
      mdown.x = x; mdown.y = y;
    });
    addEventListener('mouseup', () => {
      if (!mdown) return;
      const m = mdown; mdown = null;
      if (this.mode === 'place') { if (m.b === 0) this.tryPlace(); else this.cancelPlace(); return; }
      if (m.b === 0) {
        if (m.moved && this.box) this.finishBox();
        else { this.box = null; this.tap(m.x, m.y, true); }
      } else if (!m.moved) this.command(...this.r.screenToWorld(m.x, m.y));
    });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const [x, y] = pos(e), cam = this.r.cam;
      const [wx, wy] = this.r.screenToWorld(x, y);
      cam.zoom = Math.max(0.7, Math.min(3.2, cam.zoom * (e.deltaY < 0 ? 1.12 : 0.89)));
      cam.x = wx - x / cam.zoom; cam.y = wy - y / cam.zoom; this.r.clampCam();
    }, { passive: false });
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { this.cancelPlace(); this.setMode(null); this.deselect(); }
      if (e.key === 's') this.g && this.g.orderStop(this.selected);
      if (e.key === ' ' || e.key === 'p') this.app.togglePause();
    });
  }

  pickUnit(wx, wy, own) {
    const g = this.g;
    const rad = Math.max(12, 20 / this.r.cam.zoom);
    let best = null, bd = rad;
    for (const u of g.units) {
      if (own === true && u.owner !== 0) continue;
      if (own === false && !g.enemies(0, u.owner)) continue;
      if (u.owner !== 0 && !g.visibleTile(Math.floor(u.x / TILE), Math.floor(u.y / TILE))) continue;
      const d = Math.hypot(u.x - wx, u.y - wy);
      if (d < bd) { bd = d; best = u; }
    }
    return best;
  }
  pickBuilding(wx, wy) {
    const tx = Math.floor(wx / TILE), ty = Math.floor(wy / TILE), m = this.g.map;
    if (!m.inside(tx, ty)) return null;
    const id = m.bld[m.idx(tx, ty)];
    if (id < 0) return null;
    const b = this.g.byId.get(id);
    if (b && b.owner !== 0 && !this.r.everSeen(b)) return null;
    return b;
  }

  tap(sx, sy, mouse) {
    const g = this.g;
    const [wx, wy] = this.r.screenToWorld(sx, sy);
    const now = performance.now();
    const dbl = now - this.lastTap.t < 320 && Math.hypot(sx - this.lastTap.x, sy - this.lastTap.y) < 30;
    this.lastTap = { t: now, x: sx, y: sy };

    if (this.mode === 'sell' || this.mode === 'repair') {
      const b = this.pickBuilding(wx, wy);
      if (b && b.owner === 0) {
        if (this.mode === 'sell') { g.sell(0, b); Audio2.play('money'); }
        else { b.repairing = !b.repairing; Audio2.play('click'); }
      } else Audio2.play('deny');
      return;
    }

    const own = this.pickUnit(wx, wy, true);
    if (own && (!this.selected.length || !this.selected.every((u) => UNITS[u.type].harvester) || own.owner === 0)) {
      // Eigene Einheit antippen: auswählen (Doppeltipp: alle dieses Typs im Bild)
      const enemyHere = this.pickUnit(wx, wy, false);
      if (!enemyHere || Math.hypot(enemyHere.x - wx, enemyHere.y - wy) > Math.hypot(own.x - wx, own.y - wy)) {
        if (dbl) {
          const vw = this.r.c.width / this.r.dpr / this.r.cam.zoom, vh = this.r.c.height / this.r.dpr / this.r.cam.zoom;
          this.selected = g.units.filter((u) => u.owner === 0 && u.type === own.type && u.x > this.r.cam.x && u.y > this.r.cam.y && u.x < this.r.cam.x + vw && u.y < this.r.cam.y + vh);
        } else if (this.addMode && !this.selected.includes(own)) this.selected.push(own);
        else this.selected = [own];
        this.selBuilding = null;
        Audio2.play('ack');
        this.updateActions();
        return;
      }
    }
    if (this.selected.length) { this.command(wx, wy); return; }
    const b = this.pickBuilding(wx, wy);
    if (b && b.owner === 0) {
      if (dbl && (b.type === 'barracks' || b.type === 'factory')) {
        for (const o of g.buildings) if (o.owner === 0 && o.type === b.type) o.primary = false;
        b.primary = true; this.flash('Primäres Gebäude gesetzt');
      }
      this.selBuilding = b; Audio2.play('click'); this.updateActions(); return;
    }
    if (this.selBuilding && (this.selBuilding.type === 'barracks' || this.selBuilding.type === 'factory')) {
      g.players[0].rally = [wx, wy];
      g.effects.push({ kind: 'ping', x: wx, y: wy, t: 0, life: 25, color: '#ffd24a' });
      this.flash('Sammelpunkt gesetzt'); Audio2.play('ack');
      return;
    }
    this.selBuilding = b || null;
    this.updateActions();
  }

  command(wx, wy) {
    const g = this.g;
    const sel = this.selected.filter((u) => !u.dead);
    if (!sel.length) return;
    const enemy = this.pickUnit(wx, wy, false) || (() => { const b = this.pickBuilding(wx, wy); return b && g.enemies(0, b.owner) ? b : null; })();
    const harv = sel.filter((u) => UNITS[u.type].harvester), army = sel.filter((u) => !UNITS[u.type].harvester);
    const dep = !enemy && this.pickBuilding(wx, wy);
    if (dep && dep.owner === 0 && dep.type === 'depot') { wx = (dep.tx + 1.5) * TILE; wy = (dep.ty + dep.h + 0.5) * TILE; this.flash('Fahrzeuge zur Reparatur'); }
    if (enemy && army.length) {
      g.orderAttack(army, enemy);
      g.effects.push({ kind: 'ping', x: wx, y: wy, t: 0, life: 20, color: '#ff5040' });
    } else if (army.length) {
      g.orderMove(army, wx, wy, this.amove);
      g.effects.push({ kind: 'ping', x: wx, y: wy, t: 0, life: 20, color: this.amove ? '#ff9040' : '#70ff70' });
    }
    if (harv.length) {
      const tx = Math.floor(wx / TILE), ty = Math.floor(wy / TILE), m = g.map;
      const b = this.pickBuilding(wx, wy);
      if (m.inside(tx, ty) && m.ore[m.idx(tx, ty)]) g.orderHarvest(harv, tx, ty);
      else if (b && b.owner === 0 && b.type === 'refinery') harv.forEach((u) => { u.order = { type: 'harvest' }; u.hstate = 'return'; u.path = null; });
      else g.orderMove(harv, wx, wy, false);
      g.effects.push({ kind: 'ping', x: wx, y: wy, t: 0, life: 20, color: '#f6d76a' });
    }
    this.cmdTime = performance.now();
    Audio2.play('ack');
  }

  finishBox() {
    const b = this.box; this.box = null;
    if (!b) return;
    const [ax, ay] = this.r.screenToWorld(Math.min(b.x0, b.x1), Math.min(b.y0, b.y1));
    const [bx, by] = this.r.screenToWorld(Math.max(b.x0, b.x1), Math.max(b.y0, b.y1));
    let units = this.g.units.filter((u) => u.owner === 0 && u.x >= ax - 6 && u.x <= bx + 6 && u.y >= ay - 6 && u.y <= by + 6);
    const combat = units.filter((u) => !UNITS[u.type].harvester);
    if (combat.length) units = combat;
    this.selected = units;
    this.selBuilding = null;
    if (units.length) Audio2.play('ack');
    if (this.boxSticky) this.toggleBox(false);
    this.updateActions();
  }

  deselect() { this.selected = []; this.selBuilding = null; this.updateActions(); }

  // ================= Platzieren =================
  startPlace(tab) {
    const type = this.g.players[0].ready[tab];
    if (!type) return;
    this.mode = 'place'; this.placing = { tab, type };
    const cam = this.r.cam, vw = this.r.c.width / this.r.dpr, vh = this.r.c.height / this.r.dpr;
    this.updateGhost(vw / 2, vh / 2);
    this.flash('Tippe/ziehe auf die Karte zum Platzieren');
    document.body.classList.add('placing');
    void cam;
  }
  updateGhost(sx, sy) {
    if (!this.placing) return;
    const d = BUILDINGS[this.placing.type];
    const [wx, wy] = this.r.screenToWorld(sx, sy - 40); // über dem Finger
    const tx = Math.round(wx / TILE - d.w / 2), ty = Math.round(wy / TILE - d.h / 2);
    this.ghost = { tx, ty, ok: this.g.canPlace(0, this.placing.type, tx, ty) };
  }
  tryPlace() {
    if (!this.ghost || !this.placing) return;
    if (this.ghost.ok && this.g.place(0, this.placing.tab, this.ghost.tx, this.ghost.ty)) {
      Audio2.play('place');
      this.cancelPlace();
    } else Audio2.play('deny');
  }
  cancelPlace() {
    if (this.mode === 'place') this.mode = null;
    this.placing = null; this.ghost = null;
    document.body.classList.remove('placing');
  }

  drawWorldOverlay(ctx) {
    const g = this.g;
    if (this.ghost && this.placing) {
      const d = BUILDINGS[this.placing.type];
      for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) {
        const tx = this.ghost.tx + x, ty = this.ghost.ty + y;
        const ok = this.ghost.ok;
        ctx.fillStyle = ok ? 'rgba(80,255,80,.35)' : 'rgba(255,60,60,.45)';
        ctx.fillRect(tx * TILE + 1, ty * TILE + 1, TILE - 2, TILE - 2);
      }
      ctx.strokeStyle = this.ghost.ok ? '#7f7' : '#f66'; ctx.lineWidth = 1.5;
      ctx.strokeRect(this.ghost.tx * TILE, this.ghost.ty * TILE, d.w * TILE, d.h * TILE);
    }
    const p = g.players[0];
    if (p.rally && this.selBuilding && (this.selBuilding.type === 'barracks' || this.selBuilding.type === 'factory')) {
      const [cx, cy] = g.center(this.selBuilding);
      ctx.strokeStyle = 'rgba(255,210,74,.8)'; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(p.rally[0], p.rally[1]); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#ffd24a'; ctx.beginPath(); ctx.arc(p.rally[0], p.rally[1], 3, 0, 7); ctx.fill();
    }
    // Wegpunkte der Auswahl (kurz nach dem Befehl)
    if (performance.now() - (this.cmdTime || 0) > 1500) return;
    ctx.strokeStyle = 'rgba(120,255,120,.35)'; ctx.lineWidth = 1;
    for (const u of this.selected) {
      if (u.order.type === 'move' && u.rx != null) { ctx.beginPath(); ctx.moveTo(u.rx, u.ry); ctx.lineTo(u.order.x, u.order.y); ctx.stroke(); }
    }
  }

  drawScreenOverlay(ctx) {
    if (this.box) {
      const b = this.box;
      ctx.strokeStyle = '#8f8'; ctx.lineWidth = 1.5; ctx.fillStyle = 'rgba(120,255,120,.1)';
      const x = Math.min(b.x0, b.x1), y = Math.min(b.y0, b.y1), w = Math.abs(b.x1 - b.x0), h = Math.abs(b.y1 - b.y0);
      ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
    }
  }

  // ================= Seitenleiste =================
  bindSidebar() {
    const $ = (id) => document.getElementById(id);
    const tapBtn = (el, fn) => {
      el.addEventListener('touchstart', (e) => { e.preventDefault(); Audio2.unlock(); fn(e); }, { passive: false });
      el.addEventListener('click', (e) => { if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return; fn(e); });
    };
    tapBtn($('bMenu'), () => this.app.togglePause());
    tapBtn($('bAll'), () => {
      const army = this.g.units.filter((u) => u.owner === 0 && !UNITS[u.type].harvester);
      this.selected = army; this.selBuilding = null; Audio2.play('ack'); this.updateActions();
    });
    tapBtn($('bBox'), () => this.toggleBox(!this.boxSticky));
    tapBtn($('bAMove'), () => { this.amove = !this.amove; $('bAMove').classList.toggle('on', this.amove); Audio2.play('click'); });
    tapBtn($('bStop'), () => { this.g.orderStop(this.selected); Audio2.play('click'); });
    tapBtn($('bDesel'), () => { this.deselect(); this.cancelPlace(); this.setMode(null); });
    tapBtn($('bHome'), () => { const hq = this.g.buildings.find((b) => b.owner === 0 && b.type === 'hq') || this.g.buildings.find((b) => b.owner === 0); if (hq) this.r.centerOn(...this.g.center(hq)); });
    tapBtn($('bSell'), () => this.setMode(this.mode === 'sell' ? null : 'sell'));
    tapBtn($('bRepair'), () => {
      if (this.selBuilding && this.selBuilding.owner === 0) { this.selBuilding.repairing = !this.selBuilding.repairing; Audio2.play('click'); return; }
      this.setMode(this.mode === 'repair' ? null : 'repair');
    });
    tapBtn($('bCancelPlace'), () => this.cancelPlace());
    const mm = $('minimap');
    const mmMove = (e) => {
      const t = e.touches ? e.touches[0] : e;
      const rc = mm.getBoundingClientRect();
      const fx = (t.clientX - rc.left) / rc.width, fy = (t.clientY - rc.top) / rc.height;
      const m = this.g.map;
      this.r.centerOn(fx * m.w * TILE, fy * m.h * TILE);
    };
    mm.addEventListener('touchstart', (e) => { e.preventDefault(); mmMove(e); }, { passive: false });
    mm.addEventListener('touchmove', (e) => { e.preventDefault(); mmMove(e); }, { passive: false });
    let mmDown = false;
    mm.addEventListener('mousedown', (e) => { mmDown = true; mmMove(e); });
    addEventListener('mousemove', (e) => { if (mmDown) mmMove(e); });
    addEventListener('mouseup', () => { mmDown = false; });
  }

  toggleBox(on) {
    this.boxSticky = on;
    document.getElementById('bBox').classList.toggle('on', on);
    Audio2.play('click');
  }

  setMode(m) {
    this.mode = m;
    document.getElementById('bSell').classList.toggle('on', m === 'sell');
    document.getElementById('bRepair').classList.toggle('on', m === 'repair');
    document.body.classList.toggle('mode-sell', m === 'sell');
    document.body.classList.toggle('mode-repair', m === 'repair');
    if (m === 'sell') this.flash('Gebäude antippen zum Verkaufen');
    if (m === 'repair') this.flash('Gebäude antippen zum Reparieren');
    Audio2.play('click');
  }

  buildTabs() {
    const tabs = document.getElementById('tabs');
    tabs.innerHTML = '';
    for (const t of BUILD_TABS) {
      const el = document.createElement('div');
      el.className = 'tab' + (t.id === this.tab ? ' on' : '');
      el.dataset.tab = t.id;
      el.innerHTML = `<span>${t.label}</span><i></i>`;
      const go = (e) => { e.preventDefault(); if (this.newItems && this.tab !== t.id) for (const k of [...this.newItems]) if (k.startsWith(this.tab + ':')) this.newItems.delete(k); this.tab = t.id; this.buildTabs(); this.buildItems(); Audio2.play('click'); };
      el.addEventListener('touchstart', go, { passive: false });
      el.addEventListener('mousedown', go);
      tabs.appendChild(el);
    }
  }

  // Wie in Red Alert: nur freigeschaltete Optionen erscheinen in der Leiste
  visibleItems(tab) {
    const g = this.g, p = g.players[0];
    return tab.items.filter((type) => {
      const def = tab.kind === 'unit' ? UNITS[type] : BUILDINGS[type];
      if (tab.kind === 'unit' ? p.queues[tab.id].some((q) => q.type === type) : (p.ready[tab.id] === type || (p.queues[tab.id] && p.queues[tab.id].type === type))) return true;
      return g.reqMet(0, def) && (tab.kind === 'unit' ? g.has(0, def.from) : g.has(0, 'hq'));
    });
  }

  // Neue Bauoptionen erkennen -> EVA-Ansage, Tab markieren
  checkUnlocks() {
    const now = new Set();
    for (const t of BUILD_TABS) for (const type of this.visibleItems(t)) now.add(t.id + ':' + type);
    const fresh = !this.avail || this.availGame !== this.g;
    const added = fresh ? [] : [...now].filter((k) => !this.avail.has(k));
    const changed = fresh || added.length || [...this.avail].some((k) => !now.has(k));
    this.avail = now; this.availGame = this.g;
    if (fresh) { this.newItems = new Set(); return false; }
    if (added.length) {
      for (const k of added) this.newItems.add(k);
      const names = added.map((k) => { const [tab, type] = k.split(':'); return (tab === 'inf' || tab === 'veh' ? UNITS : BUILDINGS)[type].name; });
      Audio2.eva('newopt1', 'Neue Bauoptionen', 1);
      this.flash('Neu verfügbar: ' + names.join(', '));
    }
    if (changed) this.buildItems();
    return changed;
  }

  buildItems() {
    if (!this.g) return;
    const box = document.getElementById('items');
    box.innerHTML = '';
    const tab = BUILD_TABS.find((t) => t.id === this.tab);
    if (!this.avail || this.availGame !== this.g) this.checkUnlocks();
    const list = this.visibleItems(tab);
    if (!list.length) {
      const need = { base: 'Bauhof', def: 'Kaserne', inf: 'Kaserne', veh: 'Waffenfabrik' }[tab.id];
      box.innerHTML = `<div class="empty">Noch nichts verfügbar.<br>Benötigt: ${need}</div>`;
    }
    for (const type of list) {
      const def = tab.kind === 'unit' ? UNITS[type] : BUILDINGS[type];
      const el = document.createElement('div');
      el.className = 'item' + (this.newItems && this.newItems.has(tab.id + ':' + type) ? ' new' : '');
      el.dataset.type = type;
      const icon = this.icon(type, tab.kind);
      el.appendChild(icon);
      const lab = document.createElement('div'); lab.className = 'lab'; lab.innerHTML = `<b>${def.short}</b><em>$${def.cost}</em>`;
      el.appendChild(lab);
      const ov = document.createElement('div'); ov.className = 'ov'; el.appendChild(ov);
      const st = document.createElement('div'); st.className = 'st'; el.appendChild(st);
      const badge = document.createElement('div'); badge.className = 'badge'; el.appendChild(badge);
      let lp = null, lpFired = false;
      const down = (e) => {
        e.preventDefault(); Audio2.unlock(); lpFired = false;
        lp = setTimeout(() => { lpFired = true; if (this.g.cancel(0, this.tab, type)) { Audio2.play('deny'); Audio2.eva('cancld1', null, 0); this.flash('Abgebrochen'); } }, 450);
      };
      const up = (e) => {
        e.preventDefault(); clearTimeout(lp);
        if (lpFired) return;
        this.itemTap(tab, type);
      };
      el.addEventListener('touchstart', down, { passive: false });
      el.addEventListener('touchend', up, { passive: false });
      el.addEventListener('mousedown', down);
      el.addEventListener('mouseup', up);
      el.addEventListener('contextmenu', (e) => { e.preventDefault(); this.g.cancel(0, this.tab, type); });
      box.appendChild(el);
    }
    this.refreshItems();
  }

  itemTap(tab, type) {
    const g = this.g, p = g.players[0];
    if (this.newItems && this.newItems.delete(tab.id + ':' + type)) { const el = document.querySelector(`#items .item[data-type="${type}"]`); if (el) el.classList.remove('new'); }
    if (tab.kind === 'building' && p.ready[tab.id] === type) { this.startPlace(tab.id); Audio2.play('click'); return; }
    if (g.queue(0, tab.id, type)) { Audio2.play('click'); Audio2.eva(tab.kind === 'unit' ? 'train1' : 'abldgin1', null, 1); }
    else {
      Audio2.play('deny');
      const def = tab.kind === 'unit' ? UNITS[type] : BUILDINGS[type];
      if (!g.reqMet(0, def)) this.flash('Benötigt: ' + def.req.map((r) => BUILDINGS[r].name).join(', '));
      else if (tab.kind === 'unit' && !g.has(0, def.from)) this.flash('Benötigt: ' + BUILDINGS[def.from].name);
      else if (tab.kind === 'building' && !g.has(0, 'hq')) this.flash('Kein Hauptquartier');
      else this.flash('Bauschleife belegt');
    }
  }

  icon(type, kind) {
    const c = document.createElement('canvas');
    const dpr = Math.min(3, devicePixelRatio || 1);
    c.width = 64 * dpr; c.height = 44 * dpr;
    const ctx = c.getContext('2d');
    if (typeof RAA !== 'undefined' && RAA.ready) {
      const cam = RAA.frame((kind === 'unit' ? RA_UNIT : RA_BLD)[type] + 'icon', 0, null);
      if (cam) { c.width = cam.width; c.height = cam.height; c.getContext('2d').drawImage(cam, 0, 0); c.classList.add('cameo'); return c; }
    }
    ctx.scale(dpr, dpr);
    const fake = { ctx, g: { tick: 0, players: this.g.players, effects: [] } };
    if (kind === 'unit') {
      ctx.translate(32, 24); ctx.scale(1.9, 1.9);
      Renderer.prototype.drawUnit.call(fake, { type, owner: 0, rx: 0, ry: 0, angle: -0.6, tAngle: -0.6, cargo: 10, id: 1 });
    } else {
      const d = BUILDINGS[type];
      const s = Math.min(58 / (d.w * TILE), 40 / (d.h * TILE));
      ctx.translate(32 - (d.w * TILE * s) / 2, 22 - (d.h * TILE * s) / 2); ctx.scale(s, s);
      Renderer.prototype.drawBuilding.call(fake, { type, owner: 0, tx: 0, ty: 0, w: d.w, h: d.h, born: -999, hp: 1, maxHp: 1, angle: -0.6, id: 1 });
    }
    return c;
  }

  refreshItems() {
    const g = this.g; if (!g) return;
    this.checkUnlocks();
    const p = g.players[0];
    const tab = BUILD_TABS.find((t) => t.id === this.tab);
    for (const el of document.querySelectorAll('#items .item')) {
      const type = el.dataset.type;
      const def = tab.kind === 'unit' ? UNITS[type] : BUILDINGS[type];
      let avail = g.reqMet(0, def) && (tab.kind === 'unit' ? g.has(0, def.from) : g.has(0, 'hq'));
      let prog = 0, status = '', count = 0;
      if (tab.kind === 'unit') {
        const q = p.queues[tab.id];
        count = q.filter((i) => i.type === type).length;
        if (q.length && q[0].type === type) { prog = q[0].progress / def.time; status = p.money < 1 && prog < 1 ? 'Geld!' : ''; }
      } else {
        const q = p.queues[tab.id];
        if (p.ready[tab.id] === type) { prog = 1; status = 'BEREIT'; }
        else if (q && q.type === type) { prog = q.progress / def.time; }
        else if (q || p.ready[tab.id]) avail = false;
      }
      el.classList.toggle('dis', !avail);
      el.classList.toggle('ready', status === 'BEREIT');
      el.querySelector('.ov').style.height = prog > 0 && prog < 1 ? `${(1 - prog) * 100}%` : '0%';
      el.querySelector('.ov').style.display = prog > 0 && prog < 1 ? 'block' : 'none';
      el.querySelector('.st').textContent = status;
      el.querySelector('.badge').textContent = count > 1 ? count : '';
    }
    // Tab-Hinweise (fertig zum Platzieren)
    for (const t of document.querySelectorAll('#tabs .tab')) {
      const id = t.dataset.tab;
      let flag = false;
      if (id === 'base' || id === 'def') flag = !!p.ready[id];
      t.classList.toggle('flag', flag);
      t.classList.toggle('new', !!this.newItems && id !== this.tab && [...this.newItems].some((k) => k.startsWith(id + ':')));
      t.querySelector('i').style.width = (() => {
        const q = p.queues[id];
        if (Array.isArray(q)) return q.length ? `${(q[0].progress / UNITS[q[0].type].time) * 100}%` : '0';
        return q ? `${(q.progress / BUILDINGS[q.type].time) * 100}%` : '0';
      })();
    }
  }

  updateActions() {
    const any = this.selected.length > 0;
    document.body.classList.toggle('has-sel', any);
    const info = document.getElementById('selInfo');
    if (any) {
      const counts = {};
      for (const u of this.selected) counts[u.type] = (counts[u.type] || 0) + 1;
      info.textContent = Object.entries(counts).map(([t, n]) => `${n}× ${UNITS[t].short}`).join('  ');
    } else if (this.selBuilding) {
      const b = this.selBuilding, d = BUILDINGS[b.type];
      info.textContent = `${d.name}  ${Math.ceil(b.hp)}/${b.maxHp}` + (b.type === 'barracks' || b.type === 'factory' ? '  · Karte antippen = Sammelpunkt' : '');
    } else info.textContent = '';
  }

  updateHUD() {
    const g = this.g, p = g.players[0];
    document.getElementById('money').textContent = '$' + Math.floor(p.money);
    const pw = document.getElementById('power');
    const max = Math.max(p.prod, p.use, 1);
    pw.querySelector('.prod').style.width = (p.prod / max) * 100 + '%';
    pw.querySelector('.use').style.left = (Math.min(p.use, max) / max) * 100 + '%';
    pw.classList.toggle('low', p.low);
    document.getElementById('powerTxt').textContent = `⚡ ${p.use}/${p.prod}`;
    this.selected = this.selected.filter((u) => !u.dead);
    if (this.selBuilding && this.selBuilding.dead) this.selBuilding = null;
    this.updateActions();
  }

  drawMinimap() {
    const g = this.g, m = g.map, mm = document.getElementById('minimap');
    const ctx = mm.getContext('2d');
    if (!this.mmBase || this.mmBase.width !== m.w) {
      this.mmBase = document.createElement('canvas'); this.mmBase.width = m.w; this.mmBase.height = m.h;
      const bx = this.mmBase.getContext('2d'), img = bx.createImageData(m.w, m.h);
      for (let i = 0; i < m.w * m.h; i++) {
        const t = m.terrain[i];
        const c = t === T_WATER ? [40, 80, 130] : t === T_ROCK ? [90, 85, 78] : t === T_SAND ? [150, 135, 95] : [70, 100, 50];
        img.data.set([...c, 255], i * 4);
      }
      bx.putImageData(img, 0, 0);
      this.mmImg = ctx.createImageData(m.w, m.h);
    }
    const W = mm.width, H = mm.height, sx = W / m.w, sy = H / m.h;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.mmBase, 0, 0, W, H);
    ctx.fillStyle = '#e7b53a';
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.ore[y * m.w + x] && g.vis[y * m.w + x]) ctx.fillRect(x * sx, y * sy, sx, sy);
    for (const b of g.buildings) {
      if (b.owner !== 0 && !this.r.everSeen(b)) continue;
      ctx.fillStyle = g.players[b.owner].color; ctx.fillRect(b.tx * sx, b.ty * sy, b.w * sx, b.h * sy);
    }
    for (const u of g.units) {
      if (g.players[u.owner].team !== g.players[0].team && !g.visibleTile(Math.floor(u.x / TILE), Math.floor(u.y / TILE))) continue;
      ctx.fillStyle = this.selected.includes(u) ? '#fff' : g.players[u.owner].color;
      ctx.fillRect(u.x / TILE * sx - 1, u.y / TILE * sy - 1, 2.5, 2.5);
    }
    // Nebel
    ctx.fillStyle = 'rgba(0,0,0,1)';
    for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
      const v = g.vis[y * m.w + x];
      if (v === 2) continue;
      ctx.globalAlpha = v === 0 ? 1 : 0.45; ctx.fillRect(x * sx, y * sy, sx + 0.5, sy + 0.5);
    }
    ctx.globalAlpha = 1;
    const cam = this.r.cam, vw = this.r.c.width / this.r.dpr / cam.zoom, vh = this.r.c.height / this.r.dpr / cam.zoom;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
    ctx.strokeRect(cam.x / TILE * sx, cam.y / TILE * sy, vw / TILE * sx, vh / TILE * sy);
  }

  flash(text) {
    const el = document.getElementById('toast');
    el.textContent = text; el.classList.add('show');
    clearTimeout(this.toastT); this.toastT = setTimeout(() => el.classList.remove('show'), 2200);
  }

  // Ereignisse aus der Simulation -> Sound/Ansage
  handleEvents() {
    const g = this.g;
    const cam = this.r.cam, vw = this.r.c.width / this.r.dpr / cam.zoom, vh = this.r.c.height / this.r.dpr / cam.zoom;
    const cx = cam.x + vw / 2, cy = cam.y + vh / 2;
    const vol = (x, y) => { const d = Math.hypot(x - cx, y - cy); return Math.max(0, 1 - Math.max(0, d - vw * 0.4) / (vw * 0.8)); };
    for (const e of g.events) {
      switch (e.type) {
        case 'shot': Audio2.play(e.snd, vol(e.x, e.y) * 0.7, e.ra); break;
        case 'impact': if (e.big) Audio2.play('boom', vol(e.x, e.y) * 0.6); break;
        case 'death': Audio2.play(e.inf ? 'death' : 'boom', vol(e.x, e.y)); if (e.owner === 0) Audio2.eva('unitlst1', null, 12); break;
        case 'bdeath': Audio2.play('bigboom', vol(e.x, e.y)); if (e.owner === 0) Audio2.eva('strclst1', 'Gebäude verloren'); break;
        case 'ready': if (e.owner === 0) { Audio2.play('ready'); Audio2.eva('conscmp1', BUILDINGS[e.type].defense ? 'Abwehr bereit' : 'Bau abgeschlossen', 0); this.flash(BUILDINGS[e.type].name + ' bereit – in der Leiste antippen'); } break;
        case 'unitready': if (e.owner === 0) Audio2.eva('unitrdy1', 'Einheit bereit', 0); break;
        case 'lowpower': Audio2.eva('lopower1', 'Zu wenig Strom'); this.flash('⚡ Zu wenig Strom – Kraftwerk bauen!'); break;
        case 'attacked': if (e.owner === 0) { Audio2.play('alert'); Audio2.eva('baseatk1', 'Basis wird angegriffen'); this.flash('⚠ Basis wird angegriffen'); this.lastAlert = [e.x, e.y]; } break;
        case 'eliminated': if (e.owner !== 0) { this.flash(g.players[e.owner].name + ' wurde besiegt!'); Audio2.eva('', 'Gegner besiegt'); } break;
        case 'gameover': Audio2.eva(e.win ? 'misnwon1' : 'misnlst1', e.win ? 'Sieg!' : 'Niederlage', 0); this.app.showEnd(e.win); break;
        case 'sold': Audio2.play('money'); break;
      }
    }
    g.events.length = 0;
  }
}
