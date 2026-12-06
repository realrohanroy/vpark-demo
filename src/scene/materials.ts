import { BoxGeometry, CanvasTexture, Color, MeshStandardMaterial, SRGBColorSpace } from 'three';

/** Draws one flat's facade: wall, a large glazed opening with mullions, and a balcony rail. */
function facadeCanvas(glow: boolean) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const win = { x: size * 0.1, y: size * 0.16, w: size * 0.8, h: size * 0.76 };

  if (glow) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, size, size);
    const grad = g.createLinearGradient(0, win.y, 0, win.y + win.h);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, '#b8b8b8');
    g.fillStyle = grad;
    g.fillRect(win.x, win.y, win.w, win.h);
  } else {
    g.fillStyle = '#efeae2';
    g.fillRect(0, 0, size, size);
    const grad = g.createLinearGradient(0, win.y, 0, win.y + win.h);
    grad.addColorStop(0, '#9fb4c4');
    grad.addColorStop(1, '#4d6477');
    g.fillStyle = grad;
    g.fillRect(win.x, win.y, win.w, win.h);
    // sky reflection streak
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.beginPath();
    g.moveTo(win.x + win.w * 0.55, win.y);
    g.lineTo(win.x + win.w * 0.75, win.y);
    g.lineTo(win.x + win.w * 0.45, win.y + win.h);
    g.lineTo(win.x + win.w * 0.25, win.y + win.h);
    g.fill();
  }
  // mullions + balcony rail (dark in the glow map so the frames read at night)
  g.fillStyle = glow ? '#000' : '#d8d2c8';
  g.fillRect(win.x + win.w / 3 - 3, win.y, 6, win.h);
  g.fillRect(win.x + (2 * win.w) / 3 - 3, win.y, 6, win.h);
  g.fillRect(win.x, win.y + win.h * 0.58, win.w, 7);
  g.strokeStyle = glow ? '#000' : '#cfc8bd';
  g.lineWidth = 6;
  g.strokeRect(win.x, win.y, win.w, win.h);

  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export const unitBox = new BoxGeometry(1, 1, 1);

/** Realistic facade look (explore mode). Instance colour stays white so the texture shows. */
export const facadeMaterial = new MeshStandardMaterial({
  map: facadeCanvas(false),
  emissiveMap: facadeCanvas(true),
  emissive: new Color('#ffc983'),
  emissiveIntensity: 0,
  roughness: 0.55,
  metalness: 0.05,
});

/** Flat colour per status (availability mode). */
export const statusMaterial = new MeshStandardMaterial({
  roughness: 0.6,
  metalness: 0,
  emissive: new Color('#ffffff'),
  emissiveIntensity: 0,
});

export const slabMaterial = new MeshStandardMaterial({ color: '#f6f3ee', roughness: 0.8 });
export const coreMaterial = new MeshStandardMaterial({ color: '#cdc5b8', roughness: 0.85 });
export const spineMaterial = new MeshStandardMaterial({ color: '#d9d3c9', roughness: 0.9 });
export const stiltMaterial = new MeshStandardMaterial({ color: '#57524c', roughness: 0.9 });
export const clubMaterial = new MeshStandardMaterial({ color: '#ebe4d8', roughness: 0.7 });

/** Applies day/dusk lighting to the shared materials. */
export function applyTimeOfDay(time: 'day' | 'dusk') {
  facadeMaterial.emissiveIntensity = time === 'dusk' ? 1.15 : 0;
  // keep status colours readable when the sun is low
  statusMaterial.emissiveIntensity = time === 'dusk' ? 0.08 : 0;
}
