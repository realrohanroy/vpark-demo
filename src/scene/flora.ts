import { BufferAttribute, BufferGeometry, DoubleSide, MeshStandardMaterial, Quaternion, ShaderChunk, Vector3 } from 'three';
import { leafTexture } from './cityTextures';

/*
 * Fractal plants: a trunk splits into smaller copies of itself (an L-system walked recursively), and the
 * last twigs carry leaf cards cut out with an alpha mask. One texture holds leaves and bark, so a whole
 * species is a single instanced draw call.
 */

function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

class Builder {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  idx: number[] = [];
  vert(p: Vector3, n: Vector3, u: number, v: number) {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    return this.pos.length / 3 - 1;
  }
  /** Tapered branch segment. */
  limb(a: Vector3, b: Vector3, ra: number, rb: number, sides: number) {
    const dir = b.clone().sub(a).normalize();
    const s = new Vector3(1, 0, 0);
    if (Math.abs(dir.x) > 0.9) s.set(0, 0, 1);
    const t = dir.clone().cross(s).normalize();
    s.copy(t).cross(dir).normalize();
    const base = this.pos.length / 3;
    for (let i = 0; i <= sides; i++) {
      const w = (i / sides) * Math.PI * 2;
      const n = s.clone().multiplyScalar(Math.cos(w)).addScaledVector(t, Math.sin(w));
      const u = 0.78 + 0.2 * (i / sides);
      this.vert(a.clone().addScaledVector(n, ra), n, u, 0);
      this.vert(b.clone().addScaledVector(n, rb), n, u, 1);
    }
    for (let i = 0; i < sides; i++) {
      const k = base + i * 2;
      this.idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  /** Leaf card; its normal leans out from the crown's centre so the whole crown shades like one soft mass. */
  card(c: Vector3, right: Vector3, up: Vector3, crown: Vector3, soft = 0.8) {
    const face = right.clone().cross(up).normalize();
    const corner = [
      [-1, -1, 0, 0],
      [1, -1, 0.745, 0],
      [1, 1, 0.745, 1],
      [-1, 1, 0, 1],
    ];
    const k = corner.map(([x, y, u, v]) => {
      const p = c.clone().addScaledVector(right, x).addScaledVector(up, y);
      const out = p.clone().sub(crown).normalize();
      return this.vert(p, out.lerp(face, 1 - soft).normalize(), u, v);
    });
    this.idx.push(k[0], k[1], k[2], k[0], k[2], k[3]);
  }
  geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setIndex(this.idx);
    return g;
  }
}

const UP = new Vector3(0, 1, 0);
function bend(dir: Vector3, tilt: number, spin: number) {
  const side = Math.abs(dir.y) > 0.95 ? new Vector3(1, 0, 0) : dir.clone().cross(UP).normalize();
  const q = new Quaternion().setFromAxisAngle(side, tilt);
  const s = new Quaternion().setFromAxisAngle(dir.clone().normalize(), spin);
  return dir.clone().applyQuaternion(q).applyQuaternion(s).normalize();
}

export interface BranchPlan {
  seed: number;
  trunk: number; // height of the clear stem
  radius: number;
  depth: number; // recursion levels
  split: number; // children per fork
  spread: number; // fork angle, radians
  shrink: number; // child length / parent length
  length: number; // first branch length
  leaf: number; // half-size of a leaf card
  cards: number; // cards per twig
  lift?: number; // pull toward the sky
  sides?: number;
}

/** Broad crown grown by recursive forking (neem, ficus, shrubs, indoor plants). */
export function branchingTree(p: BranchPlan) {
  const r = rng(p.seed);
  const b = new Builder();
  const top = new Vector3((r() - 0.5) * 0.1 * p.trunk, p.trunk, (r() - 0.5) * 0.1 * p.trunk);
  if (p.trunk > 0) b.limb(new Vector3(), top, p.radius, p.radius * 0.72, p.sides ?? 6);
  const crown = top.clone().add(new Vector3(0, p.length * 0.6, 0));
  const grow = (at: Vector3, dir: Vector3, len: number, rad: number, level: number) => {
    const end = at.clone().addScaledVector(dir, len);
    b.limb(at, end, rad, rad * 0.62, Math.max(3, (p.sides ?? 6) - level - 1));
    if (level >= p.depth) {
      for (let i = 0; i < p.cards; i++) {
        const c = end.clone().add(new Vector3(r() - 0.5, r() - 0.4, r() - 0.5).multiplyScalar(len * 0.9));
        const a = new Vector3(r() - 0.5, (r() - 0.5) * 0.8, r() - 0.5).normalize();
        const u = a.clone().cross(new Vector3(r() - 0.5, r() - 0.5, r() - 0.5)).normalize();
        const s = p.leaf * (0.75 + r() * 0.5);
        b.card(c, a.multiplyScalar(s), u.multiplyScalar(s * 1.1), crown);
      }
      return;
    }
    const spin0 = r() * Math.PI * 2;
    for (let i = 0; i < p.split; i++) {
      const d = bend(dir, p.spread * (0.7 + r() * 0.6), spin0 + (i / p.split) * Math.PI * 2 + (r() - 0.5) * 0.7);
      d.y += p.lift ?? 0.12;
      grow(end, d.normalize(), len * p.shrink * (0.85 + r() * 0.3), rad * 0.6, level + 1);
    }
  };
  const n = p.split + 1;
  for (let i = 0; i < n; i++) {
    const d = bend(UP, p.spread * (0.8 + r() * 0.5), (i / n) * Math.PI * 2 + r() * 0.6);
    grow(top, d, p.length * (0.85 + r() * 0.3), p.radius * 0.6, 1);
  }
  return b.geometry();
}

/** Ashoka: a narrow drooping column, the classic hedge tree of Indian housing societies. */
export function columnTree(cards: number) {
  const r = rng(31);
  const b = new Builder();
  b.limb(new Vector3(), new Vector3(0, 6, 0), 0.12, 0.03, 5);
  for (let i = 0; i < cards; i++) {
    const t = i / cards;
    const y = 0.9 + t * 5.6;
    const a = i * 2.399963; // golden angle
    const rad = 0.62 * Math.pow(1 - t, 0.55) + 0.06;
    const out = new Vector3(Math.cos(a), 0, Math.sin(a));
    const side = new Vector3(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.55 * (1 - t * 0.5));
    const down = out.clone().multiplyScalar(0.28).add(new Vector3(0, -0.72 * (0.85 + r() * 0.3), 0));
    b.card(new Vector3(out.x * rad, y, out.z * rad), side, down.multiplyScalar(-1), new Vector3(0, y - 0.2, 0), 0.85);
  }
  return b.geometry();
}

/** Palm: bare curved stem, arching fronds (each frond is three hinged cards). */
export function palmTree(height: number, fronds: number, len: number, seed = 9) {
  const r = rng(seed);
  const b = new Builder();
  let at = new Vector3();
  for (let i = 1; i <= 4; i++) {
    const to = new Vector3(Math.sin(i * 0.3) * 0.06 * height, (height * i) / 4, 0);
    if (height > 0) b.limb(at, to, 0.17 - i * 0.02, 0.15 - i * 0.02, 6);
    at = to;
  }
  for (let i = 0; i < fronds; i++) {
    const a = i * 2.399963;
    let pitch = 0.95 - (i / fronds) * 1.15 + (r() - 0.5) * 0.2;
    const side = new Vector3(-Math.sin(a), 0, Math.cos(a));
    let p = at.clone();
    const seg = 3;
    const wid = len * 0.24;
    let prev: number[] | null = null;
    for (let s = 0; s <= seg; s++) {
      const u = 0.745 * (s / seg);
      const n = new Vector3(-Math.cos(a) * Math.sin(pitch), Math.cos(pitch), -Math.sin(a) * Math.sin(pitch));
      const cur = [
        b.vert(p.clone().addScaledVector(side, -wid).add(new Vector3(0, -wid * 0.35, 0)), n, u, 0),
        b.vert(p.clone(), n, u, 0.5),
        b.vert(p.clone().addScaledVector(side, wid).add(new Vector3(0, -wid * 0.35, 0)), n, u, 1),
      ];
      if (prev) for (const q of [0, 1]) b.idx.push(prev[q], cur[q], cur[q + 1], prev[q], cur[q + 1], prev[q + 1]);
      prev = cur;
      p = p.clone().add(new Vector3(Math.cos(a) * Math.cos(pitch), Math.sin(pitch), Math.sin(a) * Math.cos(pitch)).multiplyScalar(len / seg));
      pitch -= 0.55;
    }
  }
  return b.geometry();
}

/** Alpha-masked foliage. Lit as if every leaf faces outward, so the backs of cards do not go black. */
export function leafMaterial(kind: 'broad' | 'narrow' | 'frond') {
  const { map, alphaMap } = leafTexture(kind);
  const m = new MeshStandardMaterial({ map, alphaMap, alphaTest: 0.38, side: DoubleSide, roughness: 0.85 });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'),
    );
  };
  m.customProgramCacheKey = () => 'leaf';
  return m;
}
