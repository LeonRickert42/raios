'use strict';
// Leser für die Original-Dateiformate der Red-Alert-Freeware (MIX, SHP, PAL, TMP, AUD).
// Es werden KEINE Spieldateien mitgeliefert – sie werden vom Nutzer lokal importiert.

const RA = {};

// ---------- Dateinamen-Hash (klassisches Westwood-Verfahren) ----------
RA.hash = (name) => {
  name = name.toUpperCase();
  while (name.length % 4) name += '\0';
  let r = 0;
  for (let i = 0; i < name.length; i += 4) {
    const v = name.charCodeAt(i) | (name.charCodeAt(i + 1) << 8) | (name.charCodeAt(i + 2) << 16) | (name.charCodeAt(i + 3) << 24);
    r = (((r << 1) | (r >>> 31)) + v) >>> 0;
  }
  return r;
};

// ---------- Blowfish (Standard, Big-Endian-Wörter) ----------
class Blowfish {
  constructor(key) {
    this.P = BF_INIT.slice(0, 18);
    this.S = [BF_INIT.slice(18, 274), BF_INIT.slice(274, 530), BF_INIT.slice(530, 786), BF_INIT.slice(786, 1042)];
    let j = 0;
    for (let i = 0; i < 18; i++) {
      let d = 0;
      for (let k = 0; k < 4; k++) { d = ((d << 8) | key[j]) >>> 0; j = (j + 1) % key.length; }
      this.P[i] = (this.P[i] ^ d) >>> 0;
    }
    const b = [0, 0];
    for (let i = 0; i < 18; i += 2) { this.enc(b); this.P[i] = b[0]; this.P[i + 1] = b[1]; }
    for (const s of this.S) for (let i = 0; i < 256; i += 2) { this.enc(b); s[i] = b[0]; s[i + 1] = b[1]; }
  }
  F(x) {
    const S = this.S;
    return ((((S[0][x >>> 24] + S[1][(x >>> 16) & 255]) >>> 0) ^ S[2][(x >>> 8) & 255]) + S[3][x & 255]) >>> 0;
  }
  enc(b) {
    let l = b[0], r = b[1];
    for (let i = 0; i < 16; i++) { l = (l ^ this.P[i]) >>> 0; r = (r ^ this.F(l)) >>> 0; [l, r] = [r, l]; }
    [l, r] = [r, l];
    b[0] = (l ^ this.P[17]) >>> 0; b[1] = (r ^ this.P[16]) >>> 0;
  }
  dec(b) {
    let l = b[0], r = b[1];
    for (let i = 17; i > 1; i--) { l = (l ^ this.P[i]) >>> 0; r = (r ^ this.F(l)) >>> 0; [l, r] = [r, l]; }
    [l, r] = [r, l];
    b[0] = (l ^ this.P[0]) >>> 0; b[1] = (r ^ this.P[1]) >>> 0;
  }
  decryptBytes(src) {
    const out = new Uint8Array(src.length), dv = new DataView(src.buffer, src.byteOffset, src.length), ov = new DataView(out.buffer);
    const b = [0, 0];
    for (let i = 0; i + 8 <= src.length; i += 8) {
      b[0] = dv.getUint32(i, false); b[1] = dv.getUint32(i + 4, false);
      this.dec(b);
      ov.setUint32(i, b[0], false); ov.setUint32(i + 4, b[1], false);
    }
    return out;
  }
}

// ---------- Schlüssel für verschlüsselte MIX-Header (öffentlicher Westwood-Schlüssel) ----------
RA.mixKey = (src80) => {
  const raw = atob('AihRvNoIbTn85FZRYNZRcT+i6KpU+maCsEqr3Q5q+LDB5tH7Tz2qQ38V');
  const len = raw.charCodeAt(1);
  let n = 0n;
  for (let i = 0; i < len; i++) n = (n << 8n) | BigInt(raw.charCodeAt(2 + i));
  const e = 0x10001n;
  const bits = n.toString(2).length;
  const a = (bits - 1) >> 3;
  const out = [];
  const modpow = (b, ex, m) => { let r = 1n; b %= m; while (ex) { if (ex & 1n) r = (r * b) % m; b = (b * b) % m; ex >>= 1n; } return r; };
  for (let off = 0; off + a + 1 <= src80.length; off += a + 1) {
    let v = 0n;
    for (let i = a; i >= 0; i--) v = (v << 8n) | BigInt(src80[off + i]);
    let r = modpow(v, e, n);
    for (let i = 0; i < a; i++) { out.push(Number(r & 255n)); r >>= 8n; }
  }
  return new Uint8Array(out.slice(0, 56));
};

// ---------- MIX-Archiv ----------
class MixFile {
  constructor(buf) {
    this.buf = buf;
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.length);
    let hdr, count, body;
    if (dv.getUint16(0, true) !== 0) {
      count = dv.getUint16(0, true);
      hdr = buf.subarray(6, 6 + 12 * count); body = 6 + 12 * count;
    } else {
      const flags = dv.getUint16(2, true);
      if (flags & 2) {
        const bf = new Blowfish(RA.mixKey(buf.subarray(4, 84)));
        const first = bf.decryptBytes(buf.slice(84, 92));
        count = first[0] | (first[1] << 8);
        const blocks = Math.ceil((6 + 12 * count) / 8) * 8;
        const dec = bf.decryptBytes(buf.slice(84, 84 + blocks));
        hdr = dec.subarray(6, 6 + 12 * count); body = 84 + blocks;
      } else {
        count = dv.getUint16(4, true);
        hdr = buf.subarray(10, 10 + 12 * count); body = 10 + 12 * count;
      }
    }
    this.index = new Map();
    const hv = new DataView(hdr.buffer, hdr.byteOffset, hdr.length);
    for (let i = 0; i < count; i++) {
      const id = hv.getUint32(i * 12, true), off = hv.getUint32(i * 12 + 4, true), size = hv.getUint32(i * 12 + 8, true);
      if (body + off + size <= buf.length) this.index.set(id, [body + off, size]);
    }
  }
  get(name) {
    const e = this.index.get(RA.hash(name));
    return e ? this.buf.subarray(e[0], e[0] + e[1]) : null;
  }
}
RA.MixFile = MixFile;

// ---------- Kompression ----------
RA.lcw = (src, dst) => {
  let s = 0, d = 0;
  while (s < src.length && d < dst.length) {
    const c = src[s++];
    if ((c & 0x80) === 0) {
      const n = (c >> 4) + 3, p = ((c & 0x0f) << 8) | src[s++];
      for (let i = 0; i < n; i++, d++) dst[d] = dst[d - p];
    } else if ((c & 0x40) === 0) {
      if (c === 0x80) break;
      const n = c & 0x3f;
      for (let i = 0; i < n; i++) dst[d++] = src[s++];
    } else if (c === 0xfe) {
      const n = src[s] | (src[s + 1] << 8), v = src[s + 2]; s += 3;
      for (let i = 0; i < n; i++) dst[d++] = v;
    } else if (c === 0xff) {
      const n = src[s] | (src[s + 1] << 8), p = src[s + 2] | (src[s + 3] << 8); s += 4;
      for (let i = 0; i < n; i++) dst[d++] = dst[p + i];
    } else {
      const n = (c & 0x3f) + 3, p = src[s] | (src[s + 1] << 8); s += 2;
      for (let i = 0; i < n; i++) dst[d++] = dst[p + i];
    }
  }
  return dst;
};

RA.xorDelta = (src, s, dst) => {
  let d = 0;
  for (;;) {
    const c = src[s++];
    if (c === undefined) break;
    if (c === 0) {
      const n = src[s++], v = src[s++];
      for (let i = 0; i < n; i++) dst[d++] ^= v;
    } else if ((c & 0x80) === 0) {
      for (let i = 0; i < c; i++) dst[d++] ^= src[s++];
    } else if (c === 0x80) {
      let n = src[s] | (src[s + 1] << 8); s += 2;
      if (n === 0) break;
      if ((n & 0x8000) === 0) d += n;
      else {
        n &= 0x7fff;
        if (n & 0x4000) { n &= 0x3fff; const v = src[s++]; for (let i = 0; i < n; i++) dst[d++] ^= v; }
        else for (let i = 0; i < n; i++) dst[d++] ^= src[s++];
      }
    } else d += c & 0x7f;
  }
  return dst;
};

// ---------- SHP (Sprites) ----------
RA.shp = (buf) => {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.length);
  const n = dv.getUint16(0, true), w = dv.getUint16(6, true), h = dv.getUint16(8, true);
  const offs = [];
  for (let i = 0; i < n + 1; i++) {
    const a = dv.getUint32(14 + i * 8, true), b = dv.getUint32(18 + i * 8, true);
    offs.push({ off: a & 0xffffff, fmt: a >>> 24, ref: b & 0xffffff, rfmt: b >>> 24 });
  }
  const frames = [], byOff = new Map();
  for (let i = 0; i < n; i++) {
    const o = offs[i];
    let px = new Uint8Array(w * h);
    const data = buf.subarray(o.off, offs[i + 1].off || buf.length);
    if (o.fmt & 0x80) { RA.lcw(data, px); byOff.set(o.off, px); }
    else if (o.fmt & 0x40) { px.set(byOff.get(o.ref) || new Uint8Array(w * h)); RA.xorDelta(buf, o.off, px); }
    else if (o.fmt & 0x20) { px.set(frames[i - 1]); RA.xorDelta(buf, o.off, px); }
    frames.push(px);
  }
  return { w, h, frames };
};

// ---------- Paletten ----------
RA.pal = (buf) => {
  const p = new Uint8Array(768);
  for (let i = 0; i < 768; i++) p[i] = (buf[i] << 2) | (buf[i] >> 4);
  return p;
};

// ---------- TMP (Gelände-Kacheln, RA-Format) ----------
// PCX (8 Bit, RLE, Palette am Ende) -> { w, h, px, pal }
RA.pcx = (buf) => {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.length);
  const w = dv.getUint16(8, true) - dv.getUint16(4, true) + 1, h = dv.getUint16(10, true) - dv.getUint16(6, true) + 1;
  const bpl = dv.getUint16(66, true), px = new Uint8Array(w * h), line = new Uint8Array(bpl);
  let s = 128;
  for (let y = 0; y < h; y++) {
    let x = 0;
    while (x < bpl && s < buf.length) {
      const c = buf[s++];
      if ((c & 0xc0) === 0xc0) { const v = buf[s++]; for (let k = c & 0x3f; k > 0 && x < bpl; k--) line[x++] = v; }
      else line[x++] = c;
    }
    px.set(line.subarray(0, w), y * w);
  }
  const pal = buf[buf.length - 769] === 12 ? buf.slice(buf.length - 768) : null;
  return { w, h, px, pal };
};

RA.tmp = (buf) => {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.length);
  const w = dv.getUint16(0, true), h = dv.getUint16(2, true);
  const imgStart = dv.getUint32(16, true), indexEnd = dv.getInt32(28, true), indexStart = dv.getInt32(36, true);
  const tiles = [];
  for (let i = indexStart; i < indexEnd; i++) {
    const b = buf[i];
    tiles.push(b === 255 ? null : buf.subarray(imgStart + b * w * h, imgStart + (b + 1) * w * h));
  }
  return { w, h, tiles };
};

// ---------- AUD (Töne & Sprache) ----------
const IMA_STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const IMA_IDX = [-1, -1, -1, -1, 2, 4, 6, 8];
const WS2 = [-2, -1, 0, 1], WS4 = [-9, -8, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 8];
RA.aud = (buf) => {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.length);
  const rate = dv.getUint16(0, true), outSize = dv.getUint32(6, true), flags = buf[10], comp = buf[11];
  const is16 = flags & 2;
  const out = new Float32Array(is16 ? outSize >> 1 : outSize);
  let s = 12, o = 0, idx = 0, cur = 0;
  while (s + 8 <= buf.length && o < out.length) {
    const csize = dv.getUint16(s, true), osize = dv.getUint16(s + 2, true);
    s += 8;
    const end = Math.min(buf.length, s + csize);
    if (comp === 99) {
      for (let i = s; i < end; i++) {
        for (const nib of [buf[i] & 15, buf[i] >> 4]) {
          const step = IMA_STEP[idx];
          let diff = step >> 3;
          if (nib & 1) diff += step >> 2;
          if (nib & 2) diff += step >> 1;
          if (nib & 4) diff += step;
          cur += nib & 8 ? -diff : diff;
          cur = Math.max(-32768, Math.min(32767, cur));
          idx = Math.max(0, Math.min(88, idx + IMA_IDX[nib & 7]));
          if (o < out.length) out[o++] = cur / 32768;
        }
      }
    } else if (comp === 1) {
      // Westwood-ADPCM (8 Bit)
      let p = s, cs = csize, v = 0x80;
      const stop = o + osize;
      if (csize === osize) { for (let i = 0; i < csize; i++) out[o++] = (buf[s + i] - 128) / 128; }
      else while (p < end && o < stop) {
        const c = buf[p++], cnt = c & 0x3f;
        switch (c >> 6) {
          case 0: for (let i = 0; i <= cnt; i++) { const b = buf[p++]; for (let k = 0; k < 4; k++) { v = Math.max(0, Math.min(255, v + WS2[(b >> (k * 2)) & 3])); out[o++] = (v - 128) / 128; } } break;
          case 1: for (let i = 0; i <= cnt; i++) { const b = buf[p++]; v = Math.max(0, Math.min(255, v + WS4[b & 15])); out[o++] = (v - 128) / 128; v = Math.max(0, Math.min(255, v + WS4[b >> 4])); out[o++] = (v - 128) / 128; } break;
          case 2:
            if (cnt & 0x20) { let d = cnt & 0x1f; if (d & 0x10) d -= 32; v = Math.max(0, Math.min(255, v + d)); out[o++] = (v - 128) / 128; }
            else for (let i = 0; i <= cnt; i++) { v = buf[p++]; out[o++] = (v - 128) / 128; }
            break;
          default: for (let i = 0; i <= cnt; i++) out[o++] = (v - 128) / 128;
        }
        void cs;
      }
    }
    s += csize;
  }
  return { rate, samples: o < out.length ? out.subarray(0, o) : out };
};

// ---------- ZIP (für ra-quickinstall.zip) ----------
RA.unzip = async (buf) => {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.length);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Keine gültige ZIP-Datei');
  const n = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = {};
  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    const lho = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + el + cl;
    if (name.endsWith('/')) continue;
    const ds = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
    const raw = buf.subarray(ds, ds + csize);
    const base = name.split('/').pop().toLowerCase();
    if (method === 0) files[base] = raw.slice();
    else if (method === 8) {
      const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      files[base] = new Uint8Array(await new Response(stream).arrayBuffer());
    }
  }
  return files;
};

if (typeof module !== 'undefined') module.exports = { RA, MixFile, Blowfish };
