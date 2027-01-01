/**
 * Render quality, chosen once at start-up. Phones and low-core devices get the light path: no corner shading
 * or glow, smaller shadow maps, lower resolution. Override with ?quality=high or ?quality=low.
 */
import { matches, PHONE_QUERY, TOUCH_QUERY } from '../ui/media';

export type Quality = 'high' | 'low';

function detect(): Quality {
  const forced = new URLSearchParams(window.location.search).get('quality');
  if (forced === 'high' || forced === 'low') return forced;
  const cores = navigator.hardwareConcurrency ?? 8;
  if (matches(PHONE_QUERY) || (matches(TOUCH_QUERY) && cores <= 6) || cores <= 4) return 'low';
  return 'high';
}

export const QUALITY: Quality = detect();
export const HIGH = QUALITY === 'high';
