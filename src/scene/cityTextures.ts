import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { CITY, CITY_R, PLOT, ROAD } from '../data/cityLayout';

/* Everything the neighbourhood is painted with, drawn in code: no image downloads. */

function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function canvas(w: number, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}

function texture(c: HTMLCanvasElement, color = true, repeat = true) {
  const t = new CanvasTexture(c);
  if (color) t.colorSpace = SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Soft blotches and fine speckle over whatever is on the canvas. */
function weather(g: CanvasRenderingContext2D, w: number, h: number, r: () => number, amount: number) {
  for (let i = 0; i < 140; i++) {
    const x = r() * w;
    const y = r() * h;
    const rad = (0.02 + r() * 0.09) * w;
    const grad = g.createRadialGradient(x, y, 0, x, y, rad);
    const dark = r() < 0.6;
    grad.addColorStop(0, dark ? `rgba(70,55,38,${amount * r()})` : `rgba(255,250,238,${amount * r()})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < (w * h) / 60; i++) {
    g.fillStyle = r() < 0.5 ? `rgba(40,32,24,${0.07 * r()})` : `rgba(255,255,255,${0.08 * r()})`;
    g.fillRect(r() * w, r() * h, 1.5, 1.5);
  }
}

export type WallStyle = 'plaster' | 'stone' | 'flats' | 'side' | 'shop';
/** Bays and floors one tile of each wall texture covers. */
export const TILE: Record<WallStyle, [number, number]> = { plaster: [4, 4], stone: [4, 4], flats: [4, 4], side: [4, 4], shop: [4, 1] };

/** A street facade. White-ish base so each building's own paint colour comes from its vertex colour. */
export function wallTexture(style: WallStyle, size: number) {
  const [cols, rows] = TILE[style];
  const r = rng(style.length * 977 + 13);
  const [c, g] = canvas(size, (size * rows) / cols);
  const [gc, gg] = canvas(size / 2, (size * rows) / cols / 2); // what glows at dusk
  const W = c.width;
  const H = c.height;
  const u = W / cols;
  const v = H / rows;
  g.fillStyle = '#f7f5f0';
  g.fillRect(0, 0, W, H);
  gg.fillStyle = '#000';
  gg.fillRect(0, 0, gc.width, gc.height);
  gg.scale(0.5, 0.5);

  if (style === 'stone') {
    // sandstone cladding courses
    for (let y = 0; y < H; y += v / 9)
      for (let x = -u; x < W; x += u / 3) {
        const o = (Math.round(y / (v / 9)) % 2) * (u / 6);
        g.fillStyle = `rgba(${150 + r() * 60},${105 + r() * 40},${70 + r() * 30},${0.1 + r() * 0.16})`;
        g.fillRect(x + o + 1, y + 1, u / 3 - 2, v / 9 - 2);
      }
  }
  weather(g, W, H, r, 0.08);

  const glass = (x: number, y: number, w: number, h: number, lit: number) => {
    const grad = g.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, '#2b3740');
    grad.addColorStop(0.5, '#4c5f6c');
    grad.addColorStop(1, '#33404a');
    g.fillStyle = grad;
    g.fillRect(x, y, w, h);
    if (r() < 0.55) {
      // curtain behind the glass
      g.fillStyle = `rgba(${200 + r() * 50},${180 + r() * 50},${150 + r() * 60},0.38)`;
      g.fillRect(x, y, w * (0.25 + r() * 0.35), h);
    }
    g.fillStyle = 'rgba(0,0,0,0.42)'; // reveal shadow
    g.fillRect(x, y, w, h * 0.13);
    g.fillRect(x, y, w * 0.05, h);
    if (r() < lit) {
      const warm = r();
      gg.fillStyle = warm < 0.75 ? `rgba(255,${196 + r() * 30},${120 + r() * 50},${0.6 + r() * 0.4})` : `rgba(215,232,255,${0.55 + r() * 0.35})`;
      gg.fillRect(x, y, w, h);
      gg.fillStyle = 'rgba(0,0,0,0.45)';
      gg.fillRect(x, y, w * 0.3 * r(), h);
    }
  };
  const window_ = (x: number, y: number, w: number, h: number, lit = 0.4) => {
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(x - u * 0.025, y - v * 0.02, w + u * 0.05, h + v * 0.045);
    glass(x, y, w, h, lit);
    g.fillStyle = '#e9e4da';
    g.fillRect(x + w / 2 - u * 0.012, y, u * 0.024, h);
    g.fillRect(x, y + h * 0.3, w, v * 0.014);
    g.strokeStyle = 'rgba(25,25,28,0.5)'; // safety grille
    g.lineWidth = Math.max(1, u * 0.006);
    for (let i = 1; i < 6; i++) {
      g.beginPath();
      g.moveTo(x, y + (h * i) / 6);
      g.lineTo(x + w, y + (h * i) / 6);
      g.stroke();
    }
    // sill stain
    const st = g.createLinearGradient(0, y + h, 0, y + h + v * 0.25);
    st.addColorStop(0, 'rgba(90,72,50,0.22)');
    st.addColorStop(1, 'rgba(90,72,50,0)');
    g.fillStyle = st;
    g.fillRect(x + w * 0.05, y + h + v * 0.02, w * 0.9, v * 0.25);
  };
  const chajja = (x: number, y: number, w: number) => {
    const sh = g.createLinearGradient(0, y, 0, y + v * 0.16);
    sh.addColorStop(0, 'rgba(45,35,28,0.5)');
    sh.addColorStop(1, 'rgba(45,35,28,0)');
    g.fillStyle = sh;
    g.fillRect(x + u * 0.03, y, w, v * 0.16);
    g.fillStyle = '#fbf9f4';
    g.fillRect(x, y - v * 0.035, w, v * 0.04);
  };

  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const x = i * u;
      const y = j * v;
      if (style === 'plaster' || style === 'stone') {
        const door = (i + j * 3) % 4 === 1;
        if (door) {
          glass(x + u * 0.16, y + v * 0.2, u * 0.4, v * 0.76, 0.35);
          g.fillStyle = '#6b4a32';
          g.fillRect(x + u * 0.6, y + v * 0.24, u * 0.24, v * 0.72);
          g.fillStyle = 'rgba(0,0,0,0.25)';
          g.fillRect(x + u * 0.63, y + v * 0.3, u * 0.18, v * 0.26);
          chajja(x + u * 0.1, y + v * 0.19, u * 0.8);
        } else {
          window_(x + u * 0.22, y + v * 0.28, u * 0.56, v * 0.42);
          chajja(x + u * 0.14, y + v * 0.24, u * 0.72);
        }
        g.fillStyle = 'rgba(60,45,30,0.16)';
        g.fillRect(x, y + v - 2, u, 2);
      } else if (style === 'flats') {
        if (i % 2) {
          glass(x + u * 0.1, y + v * 0.14, u * 0.8, v * 0.82, 0.5);
          g.fillStyle = '#e4dfd5';
          g.fillRect(x + u * 0.48, y + v * 0.14, u * 0.03, v * 0.82);
        } else window_(x + u * 0.2, y + v * 0.24, u * 0.6, v * 0.44, 0.5);
        g.fillStyle = 'rgba(120,90,70,0.25)';
        g.fillRect(x, y + v * 0.95, u, v * 0.05);
      } else if (style === 'side') {
        if (r() < 0.55) {
          window_(x + u * 0.3, y + v * 0.28, u * 0.38, v * 0.38, 0.35);
          chajja(x + u * 0.25, y + v * 0.25, u * 0.48);
        } else if (r() < 0.5) window_(x + u * 0.42, y + v * 0.2, u * 0.15, v * 0.14, 0.3);
        if (r() < 0.3) {
          g.fillStyle = 'rgba(150,140,125,0.9)'; // drain pipe
          g.fillRect(x + u * 0.1, y, u * 0.025, v);
          g.fillStyle = 'rgba(0,0,0,0.2)';
          g.fillRect(x + u * 0.125, y, u * 0.015, v);
        }
      } else {
        // shopfront: open shop, glazed shop or rolling shutter
        const k = [0, 1, 0, 2][i];
        g.fillStyle = '#d8d2c6';
        g.fillRect(x, y, u, v);
        const sx = x + u * 0.07;
        const sw = u * 0.86;
        const sy = y + v * 0.3;
        const sh = v * 0.66;
        if (k === 2) {
          for (let q = 0; q < 18; q++) {
            g.fillStyle = q % 2 ? '#8f989e' : '#747d83';
            g.fillRect(sx, sy + (sh * q) / 18, sw, sh / 18 + 1);
          }
        } else {
          g.fillStyle = k ? '#4d626c' : '#4a3d31';
          g.fillRect(sx, sy, sw, sh);
          for (let q = 0; q < 46; q++) {
            // goods on shelves
            g.fillStyle = `hsla(${r() * 360},${25 + r() * 45}%,${40 + r() * 35}%,0.75)`;
            g.fillRect(sx + r() * sw * 0.94, sy + sh * (0.15 + 0.2 * Math.floor(r() * 4)), sw * 0.05, sh * (0.06 + r() * 0.1));
          }
          if (k) {
            g.fillStyle = 'rgba(190,215,225,0.25)';
            g.fillRect(sx, sy, sw, sh);
            g.fillStyle = '#c9cdd0';
            g.fillRect(sx + sw / 2 - 2, sy, 4, sh);
          }
          gg.fillStyle = 'rgba(255,236,205,0.95)';
          gg.fillRect(sx, sy, sw, sh * 0.8);
        }
        const s2 = g.createLinearGradient(0, sy, 0, sy + sh * 0.3);
        s2.addColorStop(0, 'rgba(0,0,0,0.6)');
        s2.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = s2;
        g.fillRect(sx, sy, sw, sh * 0.3);
      }
    }
  return { map: texture(c), glow: texture(gc) };
}

/** Flat roofs, parapets and plain plaster: water stains, patched screed, tar joints. Tiles every ~12 m. */
export function roofTexture() {
  const r = rng(71);
  const [c, g] = canvas(512);
  g.fillStyle = '#e9e5dd';
  g.fillRect(0, 0, 512, 512);
  weather(g, 512, 512, r, 0.13);
  g.strokeStyle = 'rgba(70,60,50,0.16)';
  g.lineWidth = 2;
  for (let i = 0; i < 512; i += 128) {
    g.strokeRect(i, -4, 128, 520);
    g.strokeRect(-4, i, 520, 128);
  }
  return texture(c);
}

/** Main road: two carriageways with lane dashes, kerbs and a planted median. u covers 24 m along the road. */
export function roadTexture() {
  const r = rng(5);
  const [c, g] = canvas(1024, 768);
  const m = 768 / (ROAD.half * 2); // pixels per metre across
  g.fillStyle = '#5a5b5d';
  g.fillRect(0, 0, 1024, 768);
  weather(g, 1024, 768, r, 0.16);
  // wheel tracks
  for (const z of [1.7, 3.5, 5.2, 7, 10.9, 12.7, 14.4, 16.2]) {
    const grad = g.createLinearGradient(0, (z - 0.5) * m, 0, (z + 0.5) * m);
    grad.addColorStop(0, 'rgba(30,30,32,0)');
    grad.addColorStop(0.5, 'rgba(30,30,32,0.16)');
    grad.addColorStop(1, 'rgba(30,30,32,0)');
    g.fillStyle = grad;
    g.fillRect(0, (z - 0.5) * m, 1024, m);
  }
  // cracks and patches
  for (let i = 0; i < 7; i++) {
    g.fillStyle = `rgba(35,35,38,${0.2 + r() * 0.2})`;
    g.fillRect(r() * 900, r() * 700, 40 + r() * 120, 20 + r() * 40);
  }
  // dust along the kerbs
  for (const [a, b] of [[0, 1.3], [18, 16.7]] as const) {
    const grad = g.createLinearGradient(0, a * m, 0, b * m);
    grad.addColorStop(0, 'rgba(196,172,134,0.85)');
    grad.addColorStop(1, 'rgba(196,172,134,0)');
    g.fillStyle = grad;
    g.fillRect(0, Math.min(a, b) * m, 1024, 1.3 * m);
  }
  g.fillStyle = '#ddd9cf';
  for (const z of [4.3, 13.7]) for (let x = 0; x < 1024; x += 256) g.fillRect(x, (z - 0.08) * m, 128, 0.16 * m);
  g.fillStyle = '#d8cfae';
  for (const z of [0.55, 17.45, 7.85, 10.15]) g.fillRect(0, (z - 0.07) * m, 1024, 0.14 * m);
  return texture(c);
}

/** Lane tarmac, 14 m tile, dusty at both edges (v runs across). */
export function laneTexture() {
  const r = rng(17);
  const [c, g] = canvas(512, 256);
  g.fillStyle = '#77736d';
  g.fillRect(0, 0, 512, 256);
  weather(g, 512, 256, r, 0.2);
  for (const flip of [0, 1]) {
    const grad = g.createLinearGradient(0, flip ? 256 : 0, 0, flip ? 200 : 56);
    grad.addColorStop(0, 'rgba(203,182,146,1)');
    grad.addColorStop(1, 'rgba(203,182,146,0)');
    g.fillStyle = grad;
    g.fillRect(0, flip ? 200 : 0, 512, 56);
  }
  for (let i = 0; i < 5; i++) {
    g.fillStyle = `rgba(50,48,46,${0.14 + r() * 0.16})`;
    g.fillRect(r() * 460, 60 + r() * 110, 30 + r() * 80, 16 + r() * 30);
  }
  return texture(c);
}

/** Fine grain that keeps large surfaces from looking flat up close (multiplied over the base colour). */
export function grainTexture(kind: 'soil' | 'grass' | 'paver') {
  const r = rng(kind.length * 31);
  const [c, g] = canvas(256);
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 256, 256);
  if (kind === 'paver') {
    for (let y = 0; y < 256; y += 16)
      for (let x = 0; x < 256; x += 32) {
        const l = 118 + r() * 30;
        g.fillStyle = `rgb(${l},${l},${l})`;
        g.fillRect(x + ((y / 16) % 2) * 16 + 1, y + 1, 30, 14);
      }
    return texture(c, false);
  }
  for (let i = 0; i < 9000; i++) {
    const l = kind === 'grass' ? 70 + r() * 120 : 88 + r() * 84;
    g.fillStyle = `rgba(${l},${l},${l},0.5)`;
    const s = kind === 'grass' ? 1 + r() * 2 : 1 + r() * 4;
    g.fillRect(r() * 256, r() * 256, kind === 'grass' ? 1 : s, s);
  }
  return texture(c, false);
}

/** The whole district from above, painted once: soil, fields, yards, parks and soft shade under buildings. */
export function groundMap(size: number) {
  const r = rng(2026);
  const [c, g] = canvas(size);
  const k = size / (CITY_R * 2);
  const X = (x: number) => (x + CITY_R) * k;
  g.fillStyle = '#c9b594';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    const x = r() * size;
    const y = r() * size;
    const rad = (8 + r() * 60) * k * 2;
    const grad = g.createRadialGradient(x, y, 0, x, y, rad);
    const col = r() < 0.4 ? '150,128,92' : r() < 0.6 ? '222,206,174' : '140,140,92';
    grad.addColorStop(0, `rgba(${col},${0.3 * r()})`);
    grad.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = grad;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  const crops = ['#8fa05a', '#a7a860', '#7c9350', '#c2ac68', '#b59a66', '#98a866', '#6f8a4a'];
  for (const p of CITY.patches) {
    const x = X(p.x - p.w / 2);
    const y = X(p.z - p.d / 2);
    const w = p.w * k;
    const h = p.d * k;
    if (p.kind === 'field') {
      g.fillStyle = crops[Math.floor(p.rnd * crops.length)];
      g.globalAlpha = 0.85;
      g.fillRect(x, y, w, h);
      g.globalAlpha = 1;
      g.strokeStyle = 'rgba(70,58,30,0.16)';
      g.lineWidth = Math.max(1, 1.2 * k);
      const along = p.rnd * 10 - Math.floor(p.rnd * 10) < 0.5;
      const step = 3.4 * k;
      g.beginPath();
      if (along) for (let q = y + step; q < y + h; q += step) { g.moveTo(x, q); g.lineTo(x + w, q); }
      else for (let q = x + step; q < x + w; q += step) { g.moveTo(q, y); g.lineTo(q, y + h); }
      g.stroke();
    } else {
      const col = { scrub: `rgba(${168 + p.rnd * 30},${150 + p.rnd * 24},${106 + p.rnd * 20},0.7)`, yard: `rgba(${196 + p.rnd * 34},${184 + p.rnd * 32},${162 + p.rnd * 34},0.9)`, park: '#82a05c', maidan: '#cdb78d', paved: `rgba(${178 + p.rnd * 24},${170 + p.rnd * 22},${158 + p.rnd * 20},1)` }[p.kind];
      g.fillStyle = col;
      g.fillRect(x, y, w, h);
      if (p.kind === 'scrub')
        for (let i = 0; i < 14; i++) {
          g.fillStyle = `rgba(${104 + r() * 40},${116 + r() * 30},62,0.5)`;
          g.beginPath();
          g.arc(x + r() * w, y + r() * h, (0.5 + r() * 1.3) * k, 0, 7);
          g.fill();
        }
      if (p.kind === 'park') {
        g.strokeStyle = '#d6c6a4';
        g.lineWidth = 2.4 * k;
        g.strokeRect(x + 7 * k, y + 7 * k, w - 14 * k, h - 14 * k);
        g.beginPath();
        g.moveTo(x, y + h / 2);
        g.lineTo(x + w, y + h / 2);
        g.moveTo(x + w / 2, y);
        g.lineTo(x + w / 2, y + h);
        g.stroke();
        g.fillStyle = '#d6c6a4';
        g.beginPath();
        g.arc(x + w / 2, y + h / 2, 5 * k, 0, 7);
        g.fill();
      }
      if (p.kind === 'maidan') {
        g.fillStyle = 'rgba(126,148,84,0.45)';
        g.beginPath();
        g.ellipse(x + w / 2, y + h / 2, w * 0.42, h * 0.42, 0, 0, 7);
        g.fill();
        g.fillStyle = '#dcc9a0';
        g.fillRect(x + w / 2 - 10 * k, y + h / 2 - 1.5 * k, 20 * k, 3 * k);
      }
    }
  }
  // lanes (drawn again as real strips near the project)
  for (const l of CITY.lanes) {
    g.fillStyle = '#c4b08c';
    g.fillRect(X(l.x - l.w / 2 - 1), X(l.z - l.d / 2), (l.w + 2) * k, l.d * k);
    g.fillStyle = '#7d7870';
    g.fillRect(X(l.x - l.w / 2 + 0.6), X(l.z - l.d / 2 + 0.6), (l.w - 1.2) * k, (l.d - 1.2) * k);
  }
  // soft contact shade around every building: drawn on a sheet of its own and blurred once. Blurring building by
  // building froze the page for 8 to 15 seconds on laptops.
  const [shade, sg] = canvas(size);
  sg.fillStyle = 'rgba(52,40,28,0.5)';
  for (const b of CITY.buildings) sg.fillRect(X(b.x - b.w / 2 - 1), X(b.z - b.d / 2 - 1), (b.w + 2) * k, (b.d + 2) * k);
  g.filter = `blur(${Math.max(1, 1.6 * k)}px)`;
  g.drawImage(shade, 0, 0);
  g.filter = 'none';
  // the plot itself
  g.fillStyle = '#86a35f';
  g.fillRect(X(PLOT.minX), X(PLOT.minZ), (PLOT.maxX - PLOT.minX) * k, (PLOT.maxZ - PLOT.minZ) * k);
  // fade to bare soil at the rim so the map has no visible edge
  const rim = g.createRadialGradient(size / 2, size / 2, size * 0.4, size / 2, size / 2, size * 0.5);
  rim.addColorStop(0, 'rgba(201,181,148,0)');
  rim.addColorStop(1, 'rgba(201,181,148,1)');
  g.fillStyle = rim;
  g.fillRect(0, 0, size, size);
  const t = texture(c, true, false);
  return t;
}

/**
 * Leaf cluster (left 3/4) and a strip of bark (right 1/4) in one texture, with the cut-out mask in its own
 * image: colour stays green under the transparent parts, so no dark fringes appear at a distance.
 */
export function leafTexture(kind: 'broad' | 'narrow' | 'frond') {
  const S = 256;
  const r = rng(kind === 'broad' ? 3 : kind === 'narrow' ? 11 : 23);
  const [c, g] = canvas(S);
  const [mc, mg] = canvas(S);
  g.fillStyle = '#4f6231';
  g.fillRect(0, 0, S, S);
  mg.fillStyle = '#000';
  mg.fillRect(0, 0, S, S);
  const leafW = S * 0.75;
  const leaf = (x: number, y: number, len: number, wid: number, a: number, l: number) => {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.fillStyle = `rgb(${l * 0.82},${l},${l * 0.56})`;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(len * 0.45, -wid, len, 0);
    g.quadraticCurveTo(len * 0.45, wid, 0, 0);
    g.fill();
    mg.setTransform(g.getTransform());
    mg.fillStyle = '#fff';
    mg.beginPath();
    mg.moveTo(0, 0);
    mg.quadraticCurveTo(len * 0.45, -wid, len, 0);
    mg.quadraticCurveTo(len * 0.45, wid, 0, 0);
    mg.fill();
    mg.resetTransform();
    g.strokeStyle = `rgba(${l * 1.15},${l * 1.25},${l * 0.8},0.5)`;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(len, 0);
    g.stroke();
    g.restore();
  };
  if (kind === 'frond') {
    // one palm frond: a midrib with leaflets, tip to the right
    for (const [q, col] of [[g, '#8c8a52'], [mg, '#fff']] as const) {
      q.strokeStyle = col;
      q.lineWidth = 4;
      q.beginPath();
      q.moveTo(2, S / 2);
      q.lineTo(leafW - 4, S / 2);
      q.stroke();
    }
    for (let i = 0; i < 44; i++) {
      const t = i / 44;
      const x = 8 + t * (leafW - 26);
      const len = S * 0.46 * Math.sin(Math.PI * (0.16 + t * 0.78));
      for (const s of [-1, 1]) leaf(x, S / 2, len, 4.6, s * (1.15 - t * 0.5), 100 + r() * 55);
    }
  } else {
    const n = kind === 'broad' ? 210 : 260;
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * leafW * 0.38;
      const len = kind === 'broad' ? 24 + r() * 18 : 22 + r() * 16;
      leaf(leafW / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d * 1.25, len, kind === 'broad' ? 9 : 4.5, a + (r() - 0.5) * 1.6, 80 + (i / n) * 78 + r() * 28);
    }
  }
  // bark
  mg.fillStyle = '#fff';
  mg.fillRect(leafW, 0, S - leafW, S);
  g.fillStyle = '#8a745c';
  g.fillRect(leafW, 0, S - leafW, S);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(50,38,28,0.35)' : 'rgba(190,165,135,0.25)';
    g.fillRect(leafW + r() * (S - leafW), r() * S, 2, 8 + r() * 26);
  }
  return { map: texture(c, true, false), alphaMap: texture(mc, false, false) };
}

/** Warm pool of light for street lamps. */
export function glowTexture() {
  const [c, g] = canvas(128);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,214,150,1)');
  grad.addColorStop(0.35, 'rgba(255,186,110,0.42)');
  grad.addColorStop(1, 'rgba(255,170,90,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return texture(c, true, false);
}
