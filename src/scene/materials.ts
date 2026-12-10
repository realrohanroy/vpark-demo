import { BoxGeometry, CanvasTexture, Color, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';

/*
 * Facade look, matched to the builder's renders (facade-sunset.jpg, aerial-front-dusk.jpg): cool light-grey
 * panels with a faint chevron pattern, slim vertical windows, charcoal joints between the flats, recessed
 * balconies with floor-to-ceiling sliding doors, timber ceilings and glass rails with bronze handrails.
 * Every texture is drawn on a canvas at start-up, so there are no image files to load.
 */

const PANEL = '#cdd0d4';
const CHARCOAL = '#3a3d42';

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}

function texture(c: HTMLCanvasElement, color = true): Texture {
  const t = new CanvasTexture(c);
  if (color) t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  return t;
}

/** Faint chevron (herringbone) relief of the grey panels. */
function chevrons(g: CanvasRenderingContext2D, w: number, h: number) {
  g.strokeStyle = 'rgba(40,44,50,0.07)';
  g.lineWidth = 1.5;
  const col = 22;
  for (let x = 0, k = 0; x < w; x += col, k++) {
    for (let y = -col; y < h + col; y += 12) {
      g.beginPath();
      if (k % 2) {
        g.moveTo(x, y);
        g.lineTo(x + col, y + col * 0.6);
      } else {
        g.moveTo(x, y + col * 0.6);
        g.lineTo(x + col, y);
      }
      g.stroke();
    }
  }
  // panel joints: one horizontal at mid-height, verticals at the column edges every 4 columns
  g.fillStyle = 'rgba(40,44,50,0.12)';
  g.fillRect(0, h * 0.5, w, 1.5);
  for (let x = 0; x < w; x += col * 4) g.fillRect(x, 0, 1.5, h);
}

/** A slim vertical window: frame, dark glass with a sky reflection, or the lit interior in the glow map. */
function slimWindow(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, glow: boolean) {
  if (glow) {
    const grad = g.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, '#b0b0b0');
    g.fillStyle = grad;
    g.fillRect(x, y, w, h);
    return;
  }
  g.fillStyle = '#8c9095';
  g.fillRect(x - 3, y - 3, w + 6, h + 6);
  const grad = g.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, '#93a6b6');
  grad.addColorStop(1, '#4c5965');
  g.fillStyle = grad;
  g.fillRect(x, y, w, h);
  g.fillStyle = 'rgba(255,255,255,0.12)';
  g.fillRect(x + w * 0.15, y, w * 0.18, h);
}

/**
 * Solid wall, tiled every 3.6 m: chevron panels with one slim window per tile (if `window`).
 * Canvas covers 3.6 m × one storey.
 */
function panelCanvas(glow: boolean, window: boolean) {
  const [c, g] = canvas(256, 200);
  g.fillStyle = glow ? '#000' : PANEL;
  g.fillRect(0, 0, 256, 200);
  if (!glow) chevrons(g, 256, 200);
  if (window) slimWindow(g, 110, 26, 36, 150, glow);
  return c;
}

/** Pier beside a balcony (stretched across its width): panel with one centred slim window. */
function pierCanvas(glow: boolean) {
  const [c, g] = canvas(256, 200);
  g.fillStyle = glow ? '#000' : PANEL;
  g.fillRect(0, 0, 256, 200);
  if (!glow) chevrons(g, 256, 200);
  slimWindow(g, 96, 22, 64, 160, glow);
  return c;
}

/** Back wall of a balcony (stretched across it): floor-to-ceiling sliding doors in charcoal frames. */
function glassCanvas(glow: boolean) {
  const [c, g] = canvas(512, 256);
  g.fillStyle = glow ? '#000' : CHARCOAL;
  g.fillRect(0, 0, 512, 256);
  const top = 10;
  const bottom = 248;
  const panes = 4;
  const fw = 8;
  const pw = (512 - fw * (panes + 1)) / panes;
  for (let i = 0; i < panes; i++) {
    const x = fw + i * (pw + fw);
    if (glow) {
      const grad = g.createLinearGradient(0, top, 0, bottom);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(1, '#a8a8a8');
      g.fillStyle = grad;
      g.fillRect(x, top, pw, bottom - top);
      // a drawn curtain on the last pane
      if (i === panes - 1) {
        g.fillStyle = 'rgba(0,0,0,0.55)';
        g.fillRect(x + pw * 0.35, top, pw * 0.65, bottom - top);
      }
    } else {
      const grad = g.createLinearGradient(0, top, 0, bottom);
      grad.addColorStop(0, '#b3c4d1');
      grad.addColorStop(0.55, '#7a8c9b');
      grad.addColorStop(1, '#56636f');
      g.fillStyle = grad;
      g.fillRect(x, top, pw, bottom - top);
      // sky reflection
      g.fillStyle = 'rgba(255,255,255,0.13)';
      g.beginPath();
      g.moveTo(x + pw * 0.55, top);
      g.lineTo(x + pw * 0.85, top);
      g.lineTo(x + pw * 0.4, bottom);
      g.lineTo(x + pw * 0.1, bottom);
      g.fill();
      // warm interior glimpsed through the glass
      g.fillStyle = 'rgba(214,176,126,0.22)';
      g.fillRect(x, bottom - 80, pw, 80);
    }
  }
  return c;
}

/** Timber strip ceiling of the balconies. */
function timberCanvas() {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#a8794e';
  g.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 8) {
    g.fillStyle = `rgba(60,35,15,${0.12 + ((x * 7) % 5) * 0.03})`;
    g.fillRect(x, 0, 1.5, 128);
  }
  return c;
}

export const unitBox = new BoxGeometry(1, 1, 1);

/**
 * Adds a per-instance light level to a material's glow: each flat's mesh has an `instanceLit` attribute
 * (0 = lights off … 1 = fully lit), so at dusk some homes glow and others stay dark.
 */
function withInstanceLight<T extends MeshStandardMaterial>(m: T): T {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float instanceLit;\nvarying float vLit;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = instanceLit;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLit;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vLit;');
  };
  m.customProgramCacheKey = () => 'instance-lit';
  return m;
}

const WARM = new Color('#ffc27a');

function facadePart(map: HTMLCanvasElement, glow: HTMLCanvasElement, roughness: number, metalness = 0.05) {
  return withInstanceLight(
    new MeshStandardMaterial({
      map: texture(map),
      emissiveMap: texture(glow),
      emissive: WARM,
      emissiveIntensity: 0,
      roughness,
      metalness,
    }),
  );
}

/** Flat walls in explore mode, by wall kind (see WALL in facade.ts): panel, glazing, pier. */
export const facadeMaterials = [
  facadePart(panelCanvas(false, true), panelCanvas(true, true), 0.7),
  // reflects the sky environment (Look.tsx)
  facadePart(glassCanvas(false), glassCanvas(true), 0.12, 0.35),
  facadePart(pierCanvas(false), pierCanvas(true), 0.7),
];

/** Flat colour per status (availability mode); glazing a shade darker so the balconies still read. */
export const statusMaterial = new MeshStandardMaterial({
  roughness: 0.6,
  metalness: 0,
  emissive: new Color('#ffffff'),
  emissiveIntensity: 0,
});
const statusGlass = new MeshStandardMaterial({ color: '#a4abb2', roughness: 0.3, metalness: 0.1 });
export const statusMaterials = [statusMaterial, statusGlass, statusMaterial];

/** Lift and stair cores: the same chevron panels, one storey per texture repeat. */
const coreMap = texture(panelCanvas(false, false));
coreMap.repeat.set(1, 20);
export const coreMaterial = new MeshStandardMaterial({ map: coreMap, roughness: 0.75 });

/** Charcoal joints between the flats. */
export const jointMaterial = new MeshStandardMaterial({ color: CHARCOAL, roughness: 0.6 });
/** Corridors and lobbies between the flats: the same panels and slim windows, lit evenly at dusk. */
export const spineMaterial = new MeshStandardMaterial({
  map: texture(panelCanvas(false, true)),
  emissiveMap: texture(panelCanvas(true, true)),
  emissive: WARM,
  emissiveIntensity: 0,
  roughness: 0.7,
});

export const slabMaterial = new MeshStandardMaterial({ color: '#e9e8e4', roughness: 0.8 });
export const stiltMaterial = new MeshStandardMaterial({ color: '#57524c', roughness: 0.9 });
export const clubMaterial = new MeshStandardMaterial({ color: '#b9bcbf', roughness: 0.8 });

// balconies
export const soffitMaterial = new MeshStandardMaterial({
  map: texture(timberCanvas()),
  roughness: 0.65,
  emissive: WARM,
  emissiveIntensity: 0,
});
export const railGlassMaterial = new MeshStandardMaterial({
  color: '#c4dbe5',
  transparent: true,
  opacity: 0.3,
  roughness: 0.05,
  metalness: 0.2,
  depthWrite: false,
});
export const handrailMaterial = new MeshStandardMaterial({ color: '#a8875a', roughness: 0.35, metalness: 0.6 });
export const planterMaterial = new MeshStandardMaterial({ color: '#4a4c50', roughness: 0.8 });
export const plantMaterial = new MeshStandardMaterial({ color: '#5f8a45', roughness: 0.95, flatShading: true });

/** Materials that only glow at dusk (street lights, bollards, pool lights …), with their dusk intensity. */
const duskGlows: { m: MeshStandardMaterial; dusk: number }[] = [];
export function glowsAtDusk<T extends MeshStandardMaterial>(m: T, dusk: number): T {
  duskGlows.push({ m, dusk });
  m.emissiveIntensity = 0;
  return m;
}

/** Applies day/dusk lighting to the shared materials. */
export function applyTimeOfDay(time: 'day' | 'dusk') {
  const dusk = time === 'dusk';
  for (const m of facadeMaterials) m.emissiveIntensity = dusk ? 1.15 : 0;
  soffitMaterial.emissiveIntensity = dusk ? 0.35 : 0;
  spineMaterial.emissiveIntensity = dusk ? 0.7 : 0; // downlights warm the timber ceilings
  for (const g of duskGlows) g.m.emissiveIntensity = dusk ? g.dusk : 0;
  // keep status colours readable when the sun is low
  statusMaterial.emissiveIntensity = dusk ? 0.08 : 0;
}
