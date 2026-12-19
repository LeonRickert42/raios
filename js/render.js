'use strict';
// Darstellung: Gelände, Gebäude, Einheiten, Effekte, Nebel
class Renderer {
  constructor(canvas, game) {
    this.c = canvas; this.ctx = canvas.getContext('2d');
    this.g = game;
    this.cam = { x: 0, y: 0, zoom: 1.6 };
    this.buildTerrain();
    this.fogC = document.createElement('canvas');
    this.fogC.width = game.map.w; this.fogC.height = game.map.h;
    this.fogCtx = this.fogC.getContext('2d');
    this.fogImg = this.fogCtx.createImageData(game.map.w, game.map.h);
  }

  buildTerrain() {
    const m = this.g.map, rng = mulberry32(7);
    const c = document.createElement('canvas');
    c.width = m.w * TILE; c.height = m.h * TILE;
    const x = c.getContext('2d');
    const col = (t, v) => {
      if (t === T_GRASS) return `hsl(${88 + v * 10},${30 + v * 8}%,${30 + v * 6}%)`;
      if (t === T_SAND) return `hsl(40,${30 + v * 6}%,${52 + v * 6}%)`;
      if (t === T_WATER) return `hsl(205,${50 + v * 10}%,${30 + v * 5}%)`;
      return `hsl(30,${8 + v * 5}%,${34 + v * 8}%)`;
    };
    for (let ty = 0; ty < m.h; ty++) for (let tx = 0; tx < m.w; tx++) {
      const t = m.terrain[m.idx(tx, ty)];
      x.fillStyle = col(t, rng());
      x.fillRect(tx * TILE, ty * TILE, TILE, TILE);
      // Details
      for (let k = 0; k < 5; k++) {
        const px = tx * TILE + rng() * TILE, py = ty * TILE + rng() * TILE;
        x.fillStyle = col(t, rng() * 1.6 - 0.3);
        x.fillRect(px, py, 2 + rng() * 3, 2 + rng() * 2);
      }
    }
    // weiche Übergänge: Ufer & Felskanten
    for (let ty = 0; ty < m.h; ty++) for (let tx = 0; tx < m.w; tx++) {
      const t = m.terrain[m.idx(tx, ty)];
      if (t === T_ROCK) {
        const px = tx * TILE, py = ty * TILE;
        x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(px + 2, py + TILE - 5, TILE - 2, 5);
        x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(px + 3, py + 3, TILE - 8, 4);
        x.fillStyle = `hsl(28,10%,${26 + rng() * 10}%)`;
        x.beginPath(); x.moveTo(px + 3, py + TILE - 4); x.lineTo(px + TILE / 2, py + 3 + rng() * 5); x.lineTo(px + TILE - 3, py + TILE - 4); x.fill();
      }
      if (t === T_WATER) {
        x.strokeStyle = 'rgba(255,255,255,.08)';
        x.beginPath(); const yy = ty * TILE + 6 + rng() * 12; x.moveTo(tx * TILE + 4, yy); x.quadraticCurveTo(tx * TILE + 12, yy - 3, tx * TILE + 20, yy); x.stroke();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const n = m.inside(tx + dx, ty + dy) ? m.terrain[m.idx(tx + dx, ty + dy)] : T_WATER;
          if (n !== T_WATER) {
            x.fillStyle = 'rgba(210,200,150,.35)';
            x.fillRect(tx * TILE + (dx > 0 ? TILE - 3 : 0), ty * TILE + (dy > 0 ? TILE - 3 : 0), dx ? 3 : TILE, dy ? 3 : TILE);
          }
        }
      }
    }
    this.terrain = c;
  }

  worldToScreen(wx, wy) { return [(wx - this.cam.x) * this.cam.zoom, (wy - this.cam.y) * this.cam.zoom]; }
  screenToWorld(sx, sy) { return [sx / this.cam.zoom + this.cam.x, sy / this.cam.zoom + this.cam.y]; }
  clampCam() {
    const m = this.g.map, vw = this.c.width / this.dpr / this.cam.zoom, vh = this.c.height / this.dpr / this.cam.zoom;
    const maxX = m.w * TILE - vw, maxY = m.h * TILE - vh;
    this.cam.x = maxX < 0 ? maxX / 2 : Math.max(0, Math.min(maxX, this.cam.x));
    this.cam.y = maxY < 0 ? maxY / 2 : Math.max(0, Math.min(maxY, this.cam.y));
  }
  centerOn(wx, wy) {
    this.cam.x = wx - this.c.width / this.dpr / this.cam.zoom / 2;
    this.cam.y = wy - this.c.height / this.dpr / this.cam.zoom / 2;
    this.clampCam();
  }

  render(alpha, ui) {
    const { ctx, g } = this, m = g.map;
    const dpr = this.dpr;
    const z = this.cam.zoom;
    const vw = this.c.width / dpr, vh = this.c.height / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, vw, vh);
    ctx.setTransform(dpr * z, 0, 0, dpr * z, -this.cam.x * z * dpr, -this.cam.y * z * dpr);
    ctx.imageSmoothingEnabled = true;

    const x0 = Math.max(0, Math.floor(this.cam.x / TILE) - 1), y0 = Math.max(0, Math.floor(this.cam.y / TILE) - 1);
    const x1 = Math.min(m.w - 1, Math.ceil((this.cam.x + vw / z) / TILE) + 1), y1 = Math.min(m.h - 1, Math.ceil((this.cam.y + vh / z) / TILE) + 1);
    const sx = x0 * TILE, sy = y0 * TILE, sw = (x1 - x0 + 1) * TILE, sh = (y1 - y0 + 1) * TILE;
    ctx.drawImage(this.terrain, sx, sy, sw, sh, sx, sy, sw, sh);

    // Brandflecken / Trümmer
    for (const d of g.decals) {
      if (d.x < sx - 20 || d.y < sy - 20 || d.x > sx + sw + 20 || d.y > sy + sh + 20) continue;
      ctx.fillStyle = d.rubble ? 'rgba(40,35,30,.55)' : 'rgba(20,15,10,.35)';
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, 7); ctx.fill();
      if (d.wreck || d.rubble) { ctx.fillStyle = 'rgba(70,65,60,.7)'; ctx.fillRect(d.x - 4, d.y - 3, 7, 5); ctx.fillRect(d.x + 1, d.y - 6, 4, 4); }
    }

    // Erz
    const t = g.tick;
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      const o = m.ore[m.idx(tx, ty)];
      if (!o) continue;
      const n = Math.min(6, 1 + Math.floor(o / 3));
      const seed = tx * 7919 + ty * 104729;
      for (let k = 0; k < n; k++) {
        const r = ((seed * (k + 3)) % 1000) / 1000, r2 = ((seed * (k + 11)) % 997) / 997;
        const px = tx * TILE + 3 + r * (TILE - 8), py = ty * TILE + 3 + r2 * (TILE - 8);
        const s = 2.5 + (o / 20) * 3 * ((k % 3) / 2 + 0.5);
        ctx.fillStyle = '#7a4d12';
        ctx.beginPath(); ctx.moveTo(px, py + s); ctx.lineTo(px + s * 0.7, py); ctx.lineTo(px + s * 1.4, py + s); ctx.fill();
        ctx.fillStyle = (k + tx) % 2 ? '#e7b53a' : '#f6d76a';
        ctx.beginPath(); ctx.moveTo(px + 0.5, py + s - 0.5); ctx.lineTo(px + s * 0.7, py + 0.5); ctx.lineTo(px + s * 0.95, py + s - 0.5); ctx.fill();
      }
    }

    // Objekte nach Y sortiert
    const objs = [];
    for (const b of g.buildings) {
      if (b.tx + b.w < x0 || b.tx > x1 || b.ty + b.h < y0 || b.ty > y1) continue;
      if (b.owner !== 0 && !this.everSeen(b)) continue;
      objs.push([(b.ty + b.h) * TILE, b]);
    }
    for (const u of g.units) {
      const ix = u.px + (u.x - u.px) * alpha, iy = u.py + (u.y - u.py) * alpha;
      u.rx = ix; u.ry = iy;
      if (ix < sx - 30 || iy < sy - 30 || ix > sx + sw + 30 || iy > sy + sh + 30) continue;
      if (g.players[u.owner].team !== g.players[0].team && !g.visibleTile(Math.floor(u.x / TILE), Math.floor(u.y / TILE))) continue;
      objs.push([iy, u]);
    }
    objs.sort((a, b) => a[0] - b[0]);
    for (const [, e] of objs) e.kind === 'b' ? this.drawBuilding(e) : this.drawUnit(e);

    // Projektile
    for (const p of g.projectiles) {
      if (p.t <= 0) continue;
      if (p.kind === 'arc') {
        ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(p.x, p.y, 2, 0, 7); ctx.fill();
        ctx.fillStyle = '#ffe9a0'; ctx.beginPath(); ctx.arc(p.x, p.y - p.z, 2.4, 0, 7); ctx.fill();
      } else if (p.kind === 'rocket') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.ang || 0);
        ctx.fillStyle = '#ddd'; ctx.fillRect(-4, -1, 7, 2);
        ctx.fillStyle = '#ffb030'; ctx.fillRect(-7, -1, 3, 2);
        ctx.restore();
      } else {
        ctx.fillStyle = '#fff6c0'; ctx.beginPath(); ctx.arc(p.x, p.y, 1.8, 0, 7); ctx.fill();
      }
    }

    // Effekte
    for (const e of g.effects) {
      if (e.t < 0) continue;
      const f = e.t / e.life;
      if (e.kind === 'tracer') {
        ctx.strokeStyle = `rgba(255,240,150,${1 - f})`; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x + (e.x2 - e.x) * 0.9, e.y + (e.y2 - e.y) * 0.9); ctx.stroke();
      } else if (e.kind === 'spark') {
        ctx.fillStyle = `rgba(255,220,120,${1 - f})`; ctx.fillRect(e.x - 1, e.y - 1, 2, 2);
      } else if (e.kind === 'smoke') {
        ctx.fillStyle = `rgba(180,180,180,${0.4 * (1 - f)})`; ctx.beginPath(); ctx.arc(e.x, e.y - f * 6, 2 + f * 4, 0, 7); ctx.fill();
      } else if (e.kind === 'boom') {
        const s = (e.size || 1) * 12;
        ctx.fillStyle = `rgba(60,50,45,${0.5 * (1 - f)})`; ctx.beginPath(); ctx.arc(e.x, e.y - f * 10, s * (0.6 + f), 0, 7); ctx.fill();
        if (f < 0.6) {
          const ff = f / 0.6;
          ctx.fillStyle = `rgba(255,${180 - ff * 120},40,${1 - ff})`; ctx.beginPath(); ctx.arc(e.x, e.y, s * (0.3 + ff * 0.7), 0, 7); ctx.fill();
          ctx.fillStyle = `rgba(255,250,200,${1 - ff})`; ctx.beginPath(); ctx.arc(e.x, e.y, s * 0.35 * (1 - ff), 0, 7); ctx.fill();
        }
      } else if (e.kind === 'blood') {
        ctx.fillStyle = `rgba(120,20,20,${0.6 * (1 - f)})`; ctx.beginPath(); ctx.arc(e.x, e.y, 3, 0, 7); ctx.fill();
      } else if (e.kind === 'ping') {
        ctx.strokeStyle = e.color || `rgba(120,255,120,${1 - f})`; ctx.globalAlpha = 1 - f; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(e.x, e.y, 4 + f * 10, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
      }
    }

    // Auswahl, Lebensbalken
    if (ui) {
      for (const u of ui.selected) if (!u.dead) this.drawSelection(u);
      for (const b of g.buildings) if (b === ui.selBuilding || (b.hp < b.maxHp && b.owner === 0)) this.drawBldSel(b, b === ui.selBuilding);
      for (const u of g.units) if (u.hp < u.maxHp && !ui.selected.includes(u) && u.hitT && g.tick - u.hitT < 90 && u.ry != null) this.hpBar(u.rx, u.ry - 12, 16, u.hp / u.maxHp);
    }

    // Nebel
    this.drawFog();

    if (ui) ui.drawWorldOverlay(ctx);
  }

  everSeen(b) {
    const g = this.g, m = g.map;
    if (g.players[b.owner].team === g.players[0].team) return true;
    for (let y = b.ty; y < b.ty + b.h; y++) for (let x = b.tx; x < b.tx + b.w; x++) if (g.vis[m.idx(x, y)] > 0) return true;
    return false;
  }

  drawFog() {
    const g = this.g, m = g.map, d = this.fogImg.data, vis = g.vis;
    for (let i = 0; i < vis.length; i++) {
      d[i * 4 + 3] = vis[i] === 2 ? 0 : vis[i] === 1 ? 120 : 255;
    }
    this.fogCtx.putImageData(this.fogImg, 0, 0);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.drawImage(this.fogC, 0, 0, m.w, m.h, -TILE / 2, -TILE / 2, m.w * TILE + TILE, m.h * TILE + TILE);
  }

  hpBar(x, y, w, f) {
    const c = this.ctx;
    c.fillStyle = 'rgba(0,0,0,.7)'; c.fillRect(x - w / 2 - 1, y - 1, w + 2, 4);
    c.fillStyle = f > 0.6 ? '#4f4' : f > 0.3 ? '#fd3' : '#f43';
    c.fillRect(x - w / 2, y, w * Math.max(0, f), 2);
  }

  drawSelection(u) {
    const c = this.ctx, d = UNITS[u.type], r = d.inf ? 7 : d.big ? 15 : 12;
    const x = u.rx, y = u.ry;
    c.strokeStyle = '#fff'; c.lineWidth = 1.2;
    const k = r * 0.45;
    c.beginPath();
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      c.moveTo(x + sx * r, y + sy * r - sy * k); c.lineTo(x + sx * r, y + sy * r); c.lineTo(x + sx * r - sx * k, y + sy * r);
    }
    c.stroke();
    this.hpBar(x, y - r - 5, r * 2, u.hp / u.maxHp);
    if (d.harvester) { c.fillStyle = '#f6d76a'; c.fillRect(x - r, y - r - 9, (r * 2) * (u.cargo / HARVEST_CAP), 2); }
  }

  drawBldSel(b, sel) {
    const c = this.ctx, x = b.tx * TILE, y = b.ty * TILE, w = b.w * TILE, h = b.h * TILE;
    if (sel) { c.strokeStyle = '#fff'; c.lineWidth = 1; c.setLineDash([4, 3]); c.strokeRect(x + 1, y + 1, w - 2, h - 2); c.setLineDash([]); }
    this.hpBar(x + w / 2, y - 4, w - 6, b.hp / b.maxHp);
    if (b.repairing) {
      c.fillStyle = (this.g.tick >> 3) % 2 ? '#ffd24a' : '#fff';
      c.font = 'bold 12px system-ui'; c.textAlign = 'center'; c.fillText('🔧', x + w / 2, y + h / 2 + 4);
    }
  }

  // ---------- Gebäude ----------
  drawBuilding(b) {
    const c = this.ctx, g = this.g, col = g.players[b.owner].color;
    const x = b.tx * TILE, y = b.ty * TILE, w = b.w * TILE, h = b.h * TILE;
    const age = g.tick - b.born;
    c.save();
    if (age < 45) { const f = age / 45; c.translate(0, y + h); c.scale(1, Math.max(0.05, f)); c.translate(0, -(y + h)); }
    // Schatten + Fundament
    c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(x + 4, y + 4, w, h);
    c.fillStyle = '#77736a'; c.fillRect(x + 1, y + 1, w - 2, h - 2);
    c.fillStyle = '#8a867c'; c.fillRect(x + 2, y + 2, w - 4, 2);
    const dark = '#4a4f55', mid = '#5f666d', light = '#7c848c';
    const lowP = BUILDINGS[b.type].power < 0 && g.players[b.owner].low;
    const t = g.tick;
    switch (b.type) {
      case 'hq': {
        c.fillStyle = dark; c.fillRect(x + 6, y + 10, w - 12, h - 16);
        c.fillStyle = mid; c.fillRect(x + 8, y + 12, w - 16, h - 22);
        c.fillStyle = light; c.beginPath(); c.arc(x + w / 2, y + 26, 13, Math.PI, 0); c.fill();
        c.fillStyle = col; c.fillRect(x + 8, y + h - 14, w - 16, 5);
        c.fillStyle = '#222'; c.fillRect(x + w / 2 - 7, y + h - 12, 14, 8);
        c.strokeStyle = '#ccc'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x + w - 14, y + 14); c.lineTo(x + w - 14, y + 2); c.stroke();
        c.fillStyle = (t >> 4) % 2 ? '#f44' : '#600'; c.fillRect(x + w - 15, y + 1, 3, 3);
        break;
      }
      case 'power': {
        for (const [ox, oy] of [[15, 18], [33, 30]]) {
          c.fillStyle = dark; c.beginPath(); c.arc(x + ox, y + oy, 10, 0, 7); c.fill();
          c.fillStyle = light; c.beginPath(); c.arc(x + ox, y + oy, 7, 0, 7); c.fill();
          c.fillStyle = '#333'; c.beginPath(); c.arc(x + ox, y + oy, 4, 0, 7); c.fill();
          if (!lowP) { const f = ((t + ox * 3) % 40) / 40; c.fillStyle = `rgba(230,230,230,${0.5 * (1 - f)})`; c.beginPath(); c.arc(x + ox, y + oy - 4 - f * 14, 3 + f * 5, 0, 7); c.fill(); }
        }
        c.fillStyle = col; c.fillRect(x + 3, y + h - 9, 14, 5);
        c.fillStyle = '#ffd24a'; c.fillRect(x + 30, y + 6, 12, 4);
        break;
      }
      case 'refinery': {
        c.fillStyle = dark; c.fillRect(x + 4, y + 4, 40, 28);
        c.fillStyle = mid; c.fillRect(x + 6, y + 6, 36, 22);
        for (const ox of [50, 62]) { c.fillStyle = light; c.beginPath(); c.arc(x + ox, y + 16, 7, 0, 7); c.fill(); c.fillStyle = '#b08a2a'; c.beginPath(); c.arc(x + ox, y + 16, 4, 0, 7); c.fill(); }
        c.fillStyle = '#3a3a3a'; c.fillRect(x + 24, y + 34, 26, 12);
        c.fillStyle = b.unloading ? '#ffd24a' : '#665'; c.fillRect(x + 27, y + 37, 20, 6);
        c.fillStyle = col; c.fillRect(x + 6, y + 30, 16, 5);
        break;
      }
      case 'barracks': {
        c.fillStyle = '#5a5a3e'; c.beginPath(); c.moveTo(x + 4, y + h - 8); c.lineTo(x + w / 2, y + 6); c.lineTo(x + w - 4, y + h - 8); c.fill();
        c.fillStyle = '#6e6e4c'; c.beginPath(); c.moveTo(x + w / 2, y + 6); c.lineTo(x + w - 4, y + h - 8); c.lineTo(x + w / 2, y + h - 8); c.fill();
        c.fillStyle = '#222'; c.fillRect(x + w / 2 - 5, y + h - 16, 10, 9);
        c.fillStyle = col; c.fillRect(x + 6, y + h - 7, w - 12, 4);
        c.strokeStyle = '#ccc'; c.beginPath(); c.moveTo(x + 8, y + 18); c.lineTo(x + 8, y + 4); c.stroke();
        c.fillStyle = col; c.fillRect(x + 8, y + 4, 8, 5);
        break;
      }
      case 'factory': {
        c.fillStyle = dark; c.fillRect(x + 4, y + 4, w - 8, h - 14);
        c.fillStyle = mid; for (let i = 0; i < 4; i++) c.fillRect(x + 6 + i * 15, y + 6, 13, h - 20);
        c.fillStyle = light; for (let i = 0; i < 4; i++) c.fillRect(x + 6 + i * 15, y + 6, 13, 3);
        c.fillStyle = '#2a2a2a'; c.fillRect(x + w / 2 - 14, y + h - 22, 28, 18);
        c.fillStyle = '#ffd24a'; for (let i = 0; i < 5; i++) c.fillRect(x + w / 2 - 14 + i * 6, y + h - 6, 3, 3);
        c.fillStyle = col; c.fillRect(x + 6, y + h - 14, 14, 5); c.fillRect(x + w - 20, y + h - 14, 14, 5);
        break;
      }
      case 'radar': {
        c.fillStyle = dark; c.fillRect(x + 6, y + 18, w - 12, h - 22);
        c.fillStyle = col; c.fillRect(x + 8, y + h - 9, w - 16, 4);
        const a = lowP ? 0 : t * 0.05;
        c.save(); c.translate(x + w / 2, y + 18);
        c.strokeStyle = '#ddd'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, 8); c.stroke();
        c.scale(Math.cos(a), 1);
        c.fillStyle = '#c8ccd0'; c.beginPath(); c.ellipse(0, 0, 13, 7, 0, 0, 7); c.fill();
        c.fillStyle = '#8a9096'; c.beginPath(); c.ellipse(0, 0, 9, 4, 0, 0, 7); c.fill();
        c.restore();
        break;
      }
      case 'pillbox': {
        c.fillStyle = '#6d6a60'; c.beginPath(); c.arc(x + 12, y + 12, 11, 0, 7); c.fill();
        c.fillStyle = '#85827a'; c.beginPath(); c.arc(x + 12, y + 11, 8, 0, 7); c.fill();
        c.save(); c.translate(x + 12, y + 12); c.rotate(b.angle);
        c.fillStyle = '#222'; c.fillRect(5, -2, 6, 4);
        if (b.flash) { c.fillStyle = '#ffe680'; c.fillRect(11, -2, 4, 4); }
        c.restore();
        c.fillStyle = col; c.fillRect(x + 7, y + 19, 10, 3);
        break;
      }
      case 'turret': {
        c.fillStyle = '#55585c'; c.fillRect(x + 2, y + 2, 20, 20);
        c.fillStyle = col; c.fillRect(x + 2, y + 18, 20, 3);
        c.save(); c.translate(x + 12, y + 12); c.rotate(b.angle);
        c.fillStyle = '#2d3135'; c.fillRect(2 - (b.recoil || 0), -2, 14, 4);
        c.fillStyle = '#8e969e'; c.beginPath(); c.arc(0, 0, 7, 0, 7); c.fill();
        c.fillStyle = '#6e767e'; c.beginPath(); c.arc(0, 0, 4, 0, 7); c.fill();
        if (b.flash) { c.fillStyle = '#ffe680'; c.beginPath(); c.arc(18, 0, 4, 0, 7); c.fill(); }
        c.restore();
        break;
      }
    }
    if (lowP && (t >> 4) % 2) { c.fillStyle = '#ffd24a'; c.font = 'bold 11px system-ui'; c.textAlign = 'center'; c.fillText('⚡', x + w / 2, y + 12); }
    if (b.primary && b.owner === 0) { c.fillStyle = '#fff'; c.font = 'bold 9px system-ui'; c.textAlign = 'left'; c.fillText('★', x + 3, y + 11); }
    // Schaden: Rauch
    if (b.hp < b.maxHp * 0.5 && (t + b.id * 7) % 8 === 0 && g.effects.length < 400) {
      g.effects.push({ kind: 'smoke', x: x + Math.random() * w, y: y + Math.random() * h * 0.6, t: 0, life: 30 });
    }
    c.restore();
  }

  // ---------- Einheiten ----------
  drawUnit(u) {
    const c = this.ctx, g = this.g, d = UNITS[u.type], col = g.players[u.owner].color;
    const x = u.rx, y = u.ry;
    c.save(); c.translate(x, y);
    if (d.inf) {
      const bob = u.moving ? Math.sin(g.tick * 0.6 + u.id) * 1 : 0;
      c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(1, 4, 4, 2, 0, 0, 7); c.fill();
      c.rotate(u.angle);
      c.fillStyle = '#222'; c.fillRect(1, 1, u.type === 'rocketeer' ? 9 : 7, 1.6);
      if (u.type === 'rocketeer') { c.fillStyle = '#556'; c.fillRect(-2, -3.5, 9, 2.4); }
      c.fillStyle = col; c.beginPath(); c.ellipse(0, bob * 0.3, 3.4, 4, 0, 0, 7); c.fill();
      c.fillStyle = '#e8c39e'; c.beginPath(); c.arc(0.5, 0, 1.9, 0, 7); c.fill();
      if (u.flash) { c.fillStyle = '#ffe680'; c.fillRect(8, 0, 3, 3); }
      c.restore(); return;
    }
    const L = d.big ? 13 : u.type === 'scout' ? 9 : 11, W = d.big ? 9.5 : u.type === 'scout' ? 6 : 7.5;
    c.fillStyle = 'rgba(0,0,0,.3)'; c.save(); c.rotate(u.angle); c.fillRect(-L + 2, -W + 3, L * 2, W * 2); c.restore();
    c.rotate(u.angle);
    if (u.type === 'scout') {
      c.fillStyle = '#222'; for (const [wx, wy] of [[-6, -6.5], [4, -6.5], [-6, 4.5], [4, 4.5]]) c.fillRect(wx, wy, 5, 2.4);
      c.fillStyle = col; c.fillRect(-L, -W + 1, L * 2, W * 2 - 2);
      c.fillStyle = 'rgba(255,255,255,.25)'; c.fillRect(-L, -W + 1, L * 2, 2);
      c.fillStyle = '#9cd'; c.fillRect(2, -3.5, 3, 7);
      c.fillStyle = '#333'; c.fillRect(-3, -1, 9, 2);
      if (u.flash) { c.fillStyle = '#ffe680'; c.fillRect(6, -1.5, 3, 3); }
    } else if (u.type === 'harvester') {
      c.fillStyle = '#2a2a2a'; c.fillRect(-L, -W - 1, L * 2, 3); c.fillRect(-L, W - 2, L * 2, 3);
      c.fillStyle = '#8b7a4a'; c.fillRect(-L + 1, -W + 2, L * 2 - 6, W * 2 - 4);
      c.fillStyle = col; c.fillRect(L - 7, -W + 2, 6, W * 2 - 4);
      c.fillStyle = '#9cd'; c.fillRect(L - 5, -3, 2, 6);
      const f = u.cargo / HARVEST_CAP;
      c.fillStyle = '#e7b53a'; c.fillRect(-L + 3, -W + 4, (L * 2 - 11) * f, W * 2 - 8);
      c.fillStyle = '#555'; c.fillRect(L - 1, -W + 1, 4, W * 2 - 2);
      if (u.mining && (g.tick >> 2) % 2) { c.fillStyle = '#f6d76a'; c.fillRect(L + 3, -3 + Math.random() * 6, 2, 2); }
    } else {
      // Kette
      c.fillStyle = '#262626'; c.fillRect(-L, -W - 1.5, L * 2, 3.5); c.fillRect(-L, W - 2, L * 2, 3.5);
      c.fillStyle = '#3c3c3c';
      const tr = u.moving ? (g.tick % 4) : 0;
      for (let i = -L + tr; i < L; i += 4) { c.fillRect(i, -W - 1.5, 1.2, 3.5); c.fillRect(i, W - 2, 1.2, 3.5); }
      c.fillStyle = shade(col, -0.25); c.fillRect(-L + 1, -W + 2, L * 2 - 2, W * 2 - 4);
      c.fillStyle = col; c.fillRect(-L + 2, -W + 3, L * 2 - 4, W * 2 - 6);
      c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(-L + 2, -W + 3, L * 2 - 4, 1.5);
      if (u.type === 'artillery') {
        c.fillStyle = '#333'; c.fillRect(-2, -1.5, 20 - (u.recoil || 0) * 2, 3);
        c.fillStyle = shade(col, -0.35); c.fillRect(-6, -4, 8, 8);
        if (u.flash) { c.fillStyle = '#ffe680'; c.beginPath(); c.arc(19, 0, 4, 0, 7); c.fill(); }
      }
    }
    if (d.turret) {
      c.rotate(u.tAngle - u.angle);
      const rec = u.recoil || 0;
      c.fillStyle = '#2b2b2b';
      if (u.type === 'heavy') { c.fillRect(2 - rec, -3.2, 15, 2.4); c.fillRect(2 - rec, 0.8, 15, 2.4); }
      else c.fillRect(2 - rec, -1.3, 13, 2.6);
      c.fillStyle = shade(col, -0.35); c.beginPath(); c.arc(0, 0, d.big ? 6.5 : 5, 0, 7); c.fill();
      c.fillStyle = shade(col, 0.1); c.beginPath(); c.arc(-1, -1, d.big ? 4 : 3, 0, 7); c.fill();
      if (u.flash) { c.fillStyle = '#ffe680'; c.beginPath(); c.arc(17, 0, 3.5, 0, 7); c.fill(); }
    }
    c.restore();
  }
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  if (f < 0) { r *= 1 + f; g *= 1 + f; b *= 1 + f; } else { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
