import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';

/** Small deterministic PRNG so textures look the same on every load. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function make(size: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void, seed = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  draw(g, rng(seed));
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function speckle(g: CanvasRenderingContext2D, r: () => number, size: number, n: number, alpha: number) {
  for (let i = 0; i < n; i++) {
    const v = r() > 0.5 ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${alpha * r()})`;
    g.fillRect(r() * size, r() * size, 1 + r() * 2, 1 + r() * 2);
  }
}

function veins(g: CanvasRenderingContext2D, r: () => number, size: number, n: number, color: string) {
  g.strokeStyle = color;
  for (let i = 0; i < n; i++) {
    g.lineWidth = 0.6 + r() * 1.6;
    g.beginPath();
    let x = r() * size;
    let y = 0;
    g.moveTo(x, y);
    while (y < size) {
      x += (r() - 0.5) * 40;
      y += 18 + r() * 30;
      g.lineTo(x, y);
    }
    g.stroke();
  }
}

/** 2' × 2' vitrified tile: one texture repeat = one tile. */
export const floorTile = () =>
  make(
    512,
    (g, r) => {
      g.fillStyle = '#e8e2d8';
      g.fillRect(0, 0, 512, 512);
      const grad = g.createLinearGradient(0, 0, 512, 512);
      grad.addColorStop(0, 'rgba(255,255,255,0.35)');
      grad.addColorStop(1, 'rgba(190,180,165,0.18)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 512, 512);
      veins(g, r, 512, 5, 'rgba(170,160,145,0.18)');
      speckle(g, r, 512, 2500, 0.05);
      g.strokeStyle = 'rgba(150,140,125,0.55)';
      g.lineWidth = 3;
      g.strokeRect(0, 0, 512, 512);
    },
    7,
  );

/** 1' × 1' anti-skid bathroom tile. */
export const bathTile = () =>
  make(
    256,
    (g, r) => {
      g.fillStyle = '#c9cbcb';
      g.fillRect(0, 0, 256, 256);
      speckle(g, r, 256, 3000, 0.12);
      g.strokeStyle = '#a7aaab';
      g.lineWidth = 4;
      g.strokeRect(0, 0, 256, 256);
    },
    3,
  );

/** Wooden deck planks for balconies: one repeat = 2 ft. */
export const deck = () =>
  make(
    512,
    (g, r) => {
      const planks = 4;
      for (let i = 0; i < planks; i++) {
        const shade = 120 + Math.floor(r() * 25);
        g.fillStyle = `rgb(${shade + 40},${shade + 5},${shade - 35})`;
        g.fillRect(0, (i * 512) / planks, 512, 512 / planks);
        g.strokeStyle = 'rgba(60,35,15,0.25)';
        for (let k = 0; k < 9; k++) {
          g.lineWidth = 1;
          g.beginPath();
          const y = (i * 512) / planks + r() * (512 / planks);
          g.moveTo(0, y);
          g.bezierCurveTo(170, y + (r() - 0.5) * 8, 340, y + (r() - 0.5) * 8, 512, y);
          g.stroke();
        }
        g.fillStyle = 'rgba(40,25,10,0.7)';
        g.fillRect(0, (i * 512) / planks, 512, 4);
      }
    },
    11,
  );

/** Statuario-style marble for the TV wall, counters and coffee table. */
export const marble = () =>
  make(
    512,
    (g, r) => {
      g.fillStyle = '#f1eeea';
      g.fillRect(0, 0, 512, 512);
      veins(g, r, 512, 7, 'rgba(120,115,110,0.28)');
      veins(g, r, 512, 14, 'rgba(160,150,140,0.14)');
      speckle(g, r, 512, 1500, 0.04);
    },
    5,
  );

/** Woven rug. */
export const rug = (base: string, line: string, seed = 2) =>
  make(
    256,
    (g, r) => {
      g.fillStyle = base;
      g.fillRect(0, 0, 256, 256);
      speckle(g, r, 256, 5000, 0.08);
      g.strokeStyle = line;
      g.lineWidth = 6;
      g.strokeRect(14, 14, 228, 228);
      g.lineWidth = 2;
      g.strokeRect(26, 26, 204, 204);
    },
    seed,
  );

/** Floor-label sprite (room name in a dark pill). */
export function labelTexture(text: string) {
  const c = document.createElement('canvas');
  const w = 512;
  const h = 128;
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.font = '600 52px Inter, system-ui, sans-serif';
  const tw = Math.min(w - 20, g.measureText(text).width + 64);
  const x = (w - tw) / 2;
  g.fillStyle = 'rgba(24,28,36,0.72)';
  g.beginPath();
  g.roundRect(x, 18, tw, 92, 46);
  g.fill();
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, 66);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}
