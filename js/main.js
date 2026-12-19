'use strict';
// Spielablauf: Menü, Schleife, Größenanpassung
const App = {
  game: null, renderer: null, ui: null, bots: [],
  paused: false, acc: 0, last: 0, speed: 1,
  settings: { mapSize: 'medium', bots: 1, difficulty: 'normal', money: 5000, alliedBots: false, speed: 1 },

  init() {
    try { Object.assign(this.settings, JSON.parse(localStorage.getItem('ic_settings') || '{}')); } catch { /* ignore */ }
    try { Object.assign(Audio2.settings, JSON.parse(localStorage.getItem('ic_audio') || '{}')); } catch { /* ignore */ }
    this.ui = new UI(this);
    this.buildMenu();
    RAA.load().then(() => this.buildRA()).catch(() => {});
    addEventListener('resize', () => this.resize());
    addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.game && !this.game.over) this.pause(true); });
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('touchmove', (e) => { if (!e.target.closest('.scroll')) e.preventDefault(); }, { passive: false });
    this.resize();
    requestAnimationFrame((t) => this.frame(t));
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  },

  buildMenu() {
    const s = this.settings;
    const opt = (id, label, options) => {
      const row = document.createElement('div'); row.className = 'row';
      row.innerHTML = `<label>${label}</label>`;
      const seg = document.createElement('div'); seg.className = 'seg';
      for (const [val, txt] of options) {
        const b = document.createElement('button');
        b.textContent = txt;
        b.classList.toggle('on', s[id] === val);
        b.onclick = () => { s[id] = val; seg.querySelectorAll('button').forEach((x) => x.classList.remove('on')); b.classList.add('on'); Audio2.unlock(); Audio2.play('click'); };
        seg.appendChild(b);
      }
      row.appendChild(seg); return row;
    };
    const box = document.getElementById('opts');
    box.innerHTML = '';
    box.append(
      opt('mapSize', 'Karte', [['small', 'Klein'], ['medium', 'Mittel'], ['large', 'Groß']]),
      opt('bots', 'Gegner', [[1, '1'], [2, '2'], [3, '3']]),
      opt('difficulty', 'Stärke', [['easy', 'Leicht'], ['normal', 'Normal'], ['hard', 'Schwer']]),
      opt('money', 'Startgeld', [[2500, '2500'], [5000, '5000'], [10000, '10000']]),
      opt('alliedBots', 'Bots', [[false, 'Alle gg. alle'], [true, 'Team gg. dich']]),
      opt('speed', 'Tempo', [[0.75, 'Langsam'], [1, 'Normal'], [1.35, 'Schnell']]),
    );
    const a = Audio2.settings;
    const tg = (key, label) => {
      const b = document.createElement('button'); b.className = 'tg' + (a[key] ? ' on' : ''); b.textContent = label;
      b.onclick = () => { a[key] = !a[key]; b.classList.toggle('on', a[key]); localStorage.setItem('ic_audio', JSON.stringify(a)); Audio2.unlock(); Audio2.play('click'); };
      return b;
    };
    const tgs = document.getElementById('toggles'); tgs.innerHTML = '';
    tgs.append(tg('sfx', '🔊 Effekte'), tg('voice', '🗣 Ansagen'));
    this.buildRA();
    document.getElementById('bStart').onclick = () => { Audio2.unlock(); this.start(); };
    document.getElementById('bResume').onclick = () => this.pause(false);
    document.getElementById('bQuit').onclick = () => this.toMenu();
    document.getElementById('bAgain').onclick = () => this.start();
    document.getElementById('bEndMenu').onclick = () => this.toMenu();
    document.getElementById('bHelp').onclick = () => document.getElementById('help').classList.add('show');
    document.getElementById('bHelpClose').onclick = () => document.getElementById('help').classList.remove('show');
    document.getElementById('bPauseHelp').onclick = () => document.getElementById('help').classList.add('show');
  },

  // Original-Grafik & Sound aus der Red-Alert-Freeware
  buildRA() {
    const box = document.getElementById('raBox'), dlg = document.getElementById('raDlg');
    const st = document.getElementById('raStatus'), inp = document.getElementById('raFile');
    box.innerHTML = '';
    const b = document.createElement('button');
    b.className = RAA.ready ? 'on' : '';
    b.textContent = RAA.ready ? '✔ Original Red-Alert-Grafik & Sound aktiv' : '🎨 Original Red-Alert-Grafik & Sound laden';
    b.onclick = () => { Audio2.unlock(); st.textContent = ''; dlg.classList.add('show'); };
    box.appendChild(b);
    if (RAA.ready) {
      const d = document.createElement('button'); d.className = 'del'; d.textContent = '✕';
      d.title = 'Original-Dateien entfernen';
      d.onclick = async () => { if (confirm('Original-Dateien vom Gerät löschen?')) { await RAA.clear(); this.buildRA(); } };
      box.appendChild(d);
    }
    document.getElementById('raLinks').innerHTML = RAA.MIRRORS.map((u, i) => `<a href="${u}" target="_blank" rel="noopener">Quelle ${i + 1}</a>`).join('');
    document.getElementById('raClose').onclick = () => dlg.classList.remove('show');
    document.getElementById('raPick').onclick = () => inp.click();
    inp.onchange = async () => {
      if (!inp.files.length) return;
      try {
        const n = await RAA.importFiles([...inp.files], (t) => { st.textContent = t; });
        st.textContent = `✔ ${n} Original-Dateien importiert!`;
        Audio2.unlock(); Audio2.eva('conscmp1');
        this.buildRA();
        setTimeout(() => dlg.classList.remove('show'), 1400);
      } catch (e) { console.error(e); st.textContent = '✕ ' + (e.message || e); }
      inp.value = '';
    };
  },

  start() {
    localStorage.setItem('ic_settings', JSON.stringify(this.settings));
    const s = this.settings;
    this.game = new Game({ mapSize: s.mapSize, bots: s.bots, difficulty: s.difficulty, money: s.money, alliedBots: s.alliedBots });
    this.speed = s.speed;
    this.bots = this.game.players.filter((p) => p.ai).map((p) => new BotAI(this.game, p.id));
    this.renderer = new Renderer(document.getElementById('view'), this.game);
    this.ui.selected = []; this.ui.selBuilding = null; this.ui.cancelPlace(); this.ui.mode = null;
    this.ui.mmBase = null; this.ui.tab = 'base'; this.ui.buildTabs(); this.ui.buildItems();
    this.resize();
    const hq = this.game.buildings.find((b) => b.owner === 0);
    this.renderer.cam.zoom = Math.min(innerWidth, innerHeight) < 500 ? 1.5 : 1.8;
    this.renderer.centerOn(...this.game.center(hq));
    this.ui.selected = this.game.units.filter((u) => u.owner === 0);
    for (const id of ['menu', 'end', 'pause']) document.getElementById(id).classList.remove('show');
    document.body.classList.add('ingame');
    this.paused = false; this.acc = 0;
    this.startTime = performance.now();
    this.ui.flash('Baue ein Kraftwerk, dann eine Raffinerie!');
    Audio2.eva('', 'Willkommen, Kommandant');
  },

  toMenu() {
    this.game = null; this.renderer = null;
    document.body.classList.remove('ingame');
    for (const id of ['end', 'pause']) document.getElementById(id).classList.remove('show');
    document.getElementById('menu').classList.add('show');
  },

  pause(on) {
    if (!this.game || this.game.over) return;
    this.paused = on;
    document.getElementById('pause').classList.toggle('show', on);
  },
  togglePause() { this.pause(!this.paused); },

  showEnd(win) {
    const g = this.game, p = g.players[0];
    const mins = Math.floor(g.tick / TICKS_PER_SEC / 60), secs = Math.floor(g.tick / TICKS_PER_SEC) % 60;
    document.getElementById('endTitle').textContent = win ? 'SIEG' : 'NIEDERLAGE';
    document.getElementById('endTitle').className = win ? 'win' : 'lose';
    document.getElementById('endStats').innerHTML =
      `Spielzeit ${mins}:${String(secs).padStart(2, '0')}<br>Abschüsse: ${p.kills} &nbsp;·&nbsp; Verluste: ${p.lost}`;
    setTimeout(() => document.getElementById('end').classList.add('show'), 1500);
  },

  resize() {
    const cv = document.getElementById('view');
    const rc = cv.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    cv.width = Math.max(1, Math.round(rc.width * dpr)); cv.height = Math.max(1, Math.round(rc.height * dpr));
    if (this.renderer) { this.renderer.dpr = dpr; this.renderer.clampCam(); }
    const mm = document.getElementById('minimap');
    const mr = mm.getBoundingClientRect();
    mm.width = Math.round(mr.width * dpr); mm.height = Math.round(mr.height * dpr);
  },

  frame(t) {
    requestAnimationFrame((tt) => this.frame(tt));
    const dt = Math.min(250, t - (this.last || t)); this.last = t;
    const g = this.game;
    if (!g) return;
    const step = 1000 / TICKS_PER_SEC / this.speed;
    if (!this.paused && !g.over) {
      this.acc += dt;
      let n = 0;
      while (this.acc >= step && n < 8) {
        g.update();
        for (const b of this.bots) b.update();
        this.acc -= step; n++;
      }
      if (n === 8) this.acc = 0;
    } else if (g.over) g.updateEffects();
    this.ui.handleEvents();
    const r = this.renderer;
    if (!r) return;
    const alpha = this.paused ? 1 : Math.min(1, this.acc / step);
    r.render(alpha, this.ui);
    const ctx = r.ctx;
    ctx.setTransform(r.dpr, 0, 0, r.dpr, 0, 0);
    this.ui.drawScreenOverlay(ctx);
    this.frameN = (this.frameN || 0) + 1;
    if (this.frameN % 4 === 0) { this.ui.refreshItems(); this.ui.updateHUD(); }
    if (this.frameN % 8 === 0) this.ui.drawMinimap();
  },
};

window.__ic = App;
addEventListener('load', () => App.init());
