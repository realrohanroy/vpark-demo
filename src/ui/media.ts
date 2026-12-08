import { useSyncExternalStore } from 'react';

/**
 * Phone layout: portrait screens up to tablet width, and any very narrow screen.
 * Keep in step with the matching @media blocks in styles.css.
 */
export const PHONE_QUERY = '(max-width: 820px) and (orientation: portrait), (max-width: 560px)';
/** Touch screens: change "click / scroll" hints to "tap / pinch". */
export const TOUCH_QUERY = '(pointer: coarse)';

export function matches(query: string) {
  return typeof window !== 'undefined' && window.matchMedia(query).matches;
}

export function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/**
 * Vertical field of view for a screen shape. Lenses are tuned for landscape screens, where `base` is the
 * vertical angle. On a portrait screen the same vertical angle shows only a thin slice sideways, so the angle
 * widens to keep roughly the landscape view across, up to `cap` degrees (wider starts to stretch the edges).
 */
export function fitFov(base: number, aspect: number, cap: number) {
  if (aspect >= 1) return base;
  const v = (2 * Math.atan(Math.tan((base * Math.PI) / 360) / aspect) * 180) / Math.PI;
  return Math.min(cap, v);
}
