import type { UnitType } from '../data/project';

/** Stills from our own 360° renders, used wherever a flat type is offered. */
export const THUMB: Record<UnitType, string> = { '1RK': '/vpark/web/thumb-1rk.webp', '2BHK': '/vpark/web/thumb-2bhk.webp' };

export const WalkIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
    <path
      d="M12 6.5c5.2 0 9.5 1.9 9.5 4.3s-4.3 4.3-9.5 4.3M12 6.5c-5.2 0-9.5 1.9-9.5 4.3 0 1.9 2.7 3.5 6.5 4.1M9.8 12.3l-.8 2.6-2.5 1.3"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
