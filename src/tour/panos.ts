import { SRGBColorSpace, TextureLoader, type Texture } from 'three';
import { PHONE_QUERY, TOUCH_QUERY, matches } from '../ui/media';

/* Rendered panoramas stay cached (a 3K panorama is ~25 MB on the GPU, so only the most recent few; fewer on phones). */
const KEEP = matches(PHONE_QUERY) || matches(TOUCH_QUERY) ? 4 : 7;
const cache = new Map<string, { p: Promise<Texture>; t?: Texture }>();

export function loadPano(url: string): Promise<Texture> {
  const hit = cache.get(url);
  if (hit) {
    cache.delete(url); // refresh: most recently used goes last
    cache.set(url, hit);
    return hit.p;
  }
  const e: { p: Promise<Texture>; t?: Texture } = {
    p: new TextureLoader().loadAsync(url).then((t) => {
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = 4;
      e.t = t;
      return t;
    }),
  };
  e.p.catch(() => cache.delete(url)); // a missing file falls back to the live 3D view; retry next time
  cache.set(url, e);
  while (cache.size > KEEP) {
    const [oldUrl, old] = cache.entries().next().value!;
    cache.delete(oldUrl);
    old.p.then((t) => t.dispose()).catch(() => {});
  }
  return e.p;
}

/** The panorama if it has already arrived. */
export const panoNow = (url?: string) => (url && cache.get(url)?.t) || null;

export function disposePanos() {
  for (const { p } of cache.values()) p.then((t) => t.dispose()).catch(() => {});
  cache.clear();
}
