'use strict';
// Original-Grafik & -Sound aus der Red-Alert-Freeware (ra-quickinstall.zip).
// Die Dateien werden NICHT mitgeliefert: der Nutzer wählt sie selbst aus,
// sie werden nur lokal auf dem Gerät (IndexedDB) gespeichert.
const RAA = (() => {
  const MIX_ORDER = ['conquer', 'temperat', 'hires', 'lores', 'local', 'sounds', 'speech', 'allies', 'russian'];
  const range = (pre, a, b, ext) => Array.from({ length: b - a + 1 }, (_, i) => `${pre}${a + i}${ext}`);
  const VERSION = 2; // erhöhen, wenn neue Dateien benötigt werden -> Hinweis zum Neu-Import
  const SHPS = ['jeep', '2tnk', '3tnk', 'arty', 'harv', 'e1', 'e3',
    '1tnk', '4tnk', 'e2', 'e4', 'apwr', 'fix', 'stek', 'tsla', 'apwrmake', 'fixmake', 'stekmake', 'tslamake',
    '1tnkicon', '4tnkicon', 'e2icon', 'e4icon', 'apwricon', 'fixicon', 'stekicon', 'tslaicon',
    'fire1', 'fire2', 'fire3', 'napalm2', 'clock', 'dd-bkgnd', 'dd-crnr', 'dd-left', 'dd-right', 'dd-top', 'dd-botm',
    'fact', 'powr', 'proc', 'tent', 'weap', 'weap2', 'dome', 'pbox', 'gun', 'silo',
    'factmake', 'powrmake', 'procmake', 'tentmake', 'weapmake', 'domemake', 'pboxmake', 'gunmake', 'silomake',
    'e1icon', 'e3icon', 'jeepicon', '2tnkicon', '3tnkicon', 'artyicon', 'harvicon', 'powricon', 'procicon',
    'tenticon', 'weapicon', 'domeicon', 'siloicon', 'pboxicon', 'gunicon',
    'fball1', 'art-exp1', 'veh-hit1', 'piff', 'piffpiff', 'dragon', 'frag1', '120mm'].map((n) => n + '.shp');
  const TEMS = ['clear1', 'w1', 'w2', 'rc01', 'rc02', 'rc03', 'rc04', 'gold01', 'gold02', 'gold03', 'gold04'].map((n) => n + '.tem');
  const AUDS = ['gun11', 'gun13', 'pillbox1', 'missile6', 'cannon1', 'cannon2', 'tank5', 'turret1',
    'kaboom12', 'kaboom15', 'kaboom22', 'kaboom25', 'kaboom30', ...range('dedman', 1, 6, ''),
    'placbldg', 'cashturn', 'ramenu1', 'scold1', 'build5',
    'conscmp1', 'unitrdy1', 'baseatk1', 'lopower1', 'nofunds1', 'train1', 'cancld1', 'onhold1', 'unitlst1',
    'misnwon1', 'misnlst1', 'abldgin1', 'newopt1', 'strclst1', 'reinfor1',
    'tesla1', 'grenade1', 'firebl3', 'fixit1', 'bleep6', 'bleep13', 'keystrok', 'clock1'].map((n) => n + '.aud');
  const VOICE = ['ackno', 'affirm1', 'await1', 'ready', 'report1', 'yessir1', 'noprob', 'ugotit', 'vehic1', 'overout', 'roger', 'ritaway'];
  const VOICES = VOICE.flatMap((n) => [0, 1, 2, 3].map((v) => `${n}.v0${v}`));
  const WANT = ['temperat.pal', 'title.pcx', ...SHPS, ...TEMS, ...AUDS, ...VOICES];

  let files = null, pal = null, ready = false;
  const shpCache = {}, tmpCache = {}, frameCache = new Map(), audCache = {};
  const ramps = {};

  // ---------- IndexedDB ----------
  const DB = 'ironclash-ra', STORE = 'files';
  function db() {
    return new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  async function idb(mode, fn) {
    const d = await db();
    return new Promise((res, rej) => {
      const tx = d.transaction(STORE, mode), st = tx.objectStore(STORE);
      const r = fn(st);
      tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error);
    });
  }

  // ---------- Import ----------
  async function importFiles(list, progress = () => {}) {
    const mixes = {};
    for (const f of list) {
      const name = f.name.toLowerCase();
      progress(`Lese ${f.name} …`);
      const buf = new Uint8Array(await f.arrayBuffer());
      if (name.endsWith('.zip')) {
        const z = await RA.unzip(buf);
        for (const k in z) if (k.endsWith('.mix')) mixes[k.replace('.mix', '')] = z[k];
      } else if (name.endsWith('.mix')) mixes[name.replace('.mix', '')] = buf;
    }
    if (!mixes.conquer || !mixes.temperat) throw new Error('conquer.mix / temperat.mix nicht gefunden – bitte ra-quickinstall.zip auswählen.');
    progress('Entpacke Original-Dateien …');
    const parsed = [];
    for (const n of MIX_ORDER) if (mixes[n]) { try { parsed.push(new MixFile(mixes[n])); } catch (e) { console.warn(n, e); } }
    const out = {};
    for (const w of WANT) for (const m of parsed) { const d = m.get(w); if (d) { out[w] = d.slice(); break; } }
    if (!out['temperat.pal'] || !out['e1.shp']) throw new Error('Wichtige Dateien fehlen (Palette/Infanterie).');
    out.__v = VERSION;
    await idb('readwrite', (st) => st.put(out, 'data'));
    await load();
    return Object.keys(out).length - 1;
  }

  async function load() {
    try { files = await idb('readonly', (st) => st.get('data')); } catch { files = null; }
    reset();
    if (!files || !files['temperat.pal']) { files = null; ready = false; return false; }
    pal = RA.pal(files['temperat.pal']);
    ready = true;
    return true;
  }
  async function clear() { await idb('readwrite', (st) => st.delete('data')); files = null; ready = false; reset(); }
  function reset() { for (const o of [shpCache, tmpCache, audCache, imgCache]) for (const k in o) delete o[k]; frameCache.clear(); }

  // ---------- Grafik ----------
  function shp(name) {
    if (!(name in shpCache)) {
      const f = files && (files[name + '.shp'] || files[name + '.tem']);
      try { shpCache[name] = f ? RA.shp(f) : null; } catch (e) { console.warn(name, e); shpCache[name] = null; }
    }
    return shpCache[name];
  }
  function tmp(name) {
    if (!(name in tmpCache)) { const f = files && files[name + '.tem']; tmpCache[name] = f ? RA.tmp(f) : null; }
    return tmpCache[name];
  }
  function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  // Teamfarben: Palettenindizes 80–95 sind der Remap-Bereich (hell → dunkel)
  function palFor(color) {
    if (!color) return pal;
    if (ramps[color]) return ramps[color];
    const p = pal.slice(), [r, g, b] = hexRgb(color);
    for (let i = 0; i < 16; i++) {
      const k = 1.35 - i * 0.075;
      p[(80 + i) * 3] = Math.min(255, r * k); p[(80 + i) * 3 + 1] = Math.min(255, g * k); p[(80 + i) * 3 + 2] = Math.min(255, b * k);
    }
    return (ramps[color] = p);
  }
  function toCanvas(px, w, h, p, opaque) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'), id = x.createImageData(w, h), d = id.data;
    for (let i = 0; i < w * h; i++) {
      const v = px[i]; if (!v && !opaque) continue;
      if (v === 4 && !opaque) { d[i * 4 + 3] = 110; continue; } // Schatten
      d[i * 4] = p[v * 3]; d[i * 4 + 1] = p[v * 3 + 1]; d[i * 4 + 2] = p[v * 3 + 2]; d[i * 4 + 3] = 255;
    }
    x.putImageData(id, 0, 0);
    return c;
  }
  // Einzelbild als Canvas (gecacht), color = Teamfarbe oder null
  function frame(name, i, color) {
    const key = name + '|' + i + '|' + (color || '');
    let c = frameCache.get(key);
    if (c === undefined) {
      const s = shp(name);
      c = s && s.frames.length ? toCanvas(s.frames[Math.max(0, Math.min(s.frames.length - 1, i))], s.w, s.h, palFor(color)) : null;
      frameCache.set(key, c);
    }
    return c;
  }
  // PCX-Bild (eigene Palette) als Canvas
  const imgCache = {};
  function image(name) {
    if (!(name in imgCache)) {
      const f = files && files[name];
      try { const p = f && RA.pcx(f); imgCache[name] = p ? toCanvas(p.px, p.w, p.h, p.pal || pal, true) : null; } catch (e) { console.warn(name, e); imgCache[name] = null; }
    }
    return imgCache[name];
  }
  function count(name) { const s = shp(name); return s ? s.frames.length : 0; }
  // Winkel (Bogenmaß, 0 = Osten, im Uhrzeigersinn) -> RA-Facing (0 = Norden, gegen den Uhrzeigersinn)
  function facing(angle, n) {
    const cw = angle + Math.PI / 2;
    return ((Math.round((-cw / (2 * Math.PI)) * n) % n) + n) % n;
  }
  // Gelände-Kachel als Pixelfeld
  function tile(name, i) { const t = tmp(name); return t ? t.tiles[i % t.tiles.length] : null; }

  // ---------- Audio ----------
  function aud(name) {
    if (!(name in audCache)) {
      const f = files && (files[name] || files[name + '.aud']);
      try { audCache[name] = f ? RA.aud(f) : null; } catch (e) { console.warn(name, e); audCache[name] = null; }
    }
    return audCache[name];
  }
  const bufCache = new Map();
  function audioBuffer(ac, name) {
    if (bufCache.has(name) && bufCache.get(name).ac === ac) return bufCache.get(name).buf;
    const a = aud(name); if (!a || !a.samples.length) return null;
    const buf = ac.createBuffer(1, a.samples.length, a.rate);
    buf.getChannelData(0).set(a.samples);
    bufCache.set(name, { ac, buf });
    return buf;
  }
  function has(name) { return !!(files && (files[name] || files[name + '.aud'] || files[name + '.shp'])); }

  return {
    get ready() { return ready; }, get pal() { return pal; },
    get outdated() { return ready && files.__v !== VERSION; },
    importFiles, load, clear, frame, count, facing, tile, shp, palFor, audioBuffer, has, toCanvas, image,
    MIRRORS: [
      'https://openra.baxxster.no/openra/ra-quickinstall.zip',
      'https://republic.community/hosted/files/command-and-conquer/openra/ra-quickinstall.zip',
      'https://openra.0x47.net/ra-quickinstall.zip',
    ],
  };
})();
