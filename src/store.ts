import { create } from 'zustand';
import { DEFAULT_STATUSES, UNITS, type Status, type TowerId, type UnitType } from './data/project';

export interface Enquiry {
  id: string;
  unitId: string | null;
  name: string;
  phone: string;
  visitDate: string;
  message: string;
  at: number;
}

export type Level = 'all' | 'low' | 'mid' | 'high';
export interface Filters {
  type: 'all' | UnitType;
  tower: 'all' | TowerId;
  level: Level;
  onlyAvailable: boolean;
}
export const NO_FILTERS: Filters = { type: 'all', tower: 'all', level: 'all', onlyAvailable: true };

/** One surface at a time, so the building stays in view: the start bar, the homes list, or photos and amenities. */
export type Panel = 'start' | 'homes' | 'about';

interface State {
  time: 'day' | 'dusk';
  panel: Panel;
  unitIdx: number | null;
  view: 'orbit' | 'balcony';
  hovered: number | null;
  filters: Filters;
  statuses: Record<string, Status>;
  views: Record<string, number>;
  enquiries: Enquiry[];
  enquiryOpen: boolean;
  salesMode: boolean;
  interacted: boolean;
  /** The 3D view has drawn its first picture. */
  sceneReady: boolean;
  /** The flat type being walked through, or null. Without a chosen flat it is a sample home. */
  tour: UnitType | null;
  /** Phones: the details panel is a bottom sheet, peeking (building in view) or full (reading details). */
  sheet: 'peek' | 'full';

  setTime: (t: 'day' | 'dusk') => void;
  setPanel: (p: Panel) => void;
  /** Opens the homes list, starting from no filters plus the given ones. */
  showHomes: (f?: Partial<Filters>) => void;
  selectUnit: (idx: number | null) => void;
  setView: (v: 'orbit' | 'balcony') => void;
  setHovered: (idx: number | null) => void;
  setFilters: (f: Partial<Filters>) => void;
  setStatus: (unitId: string, status: Status) => void;
  setEnquiryOpen: (open: boolean) => void;
  addEnquiry: (e: Omit<Enquiry, 'id' | 'at'>) => void;
  toggleSales: () => void;
  markInteracted: () => void;
  openTour: (type: UnitType) => void;
  closeTour: () => void;
  setSheet: (sheet: 'peek' | 'full') => void;
  back: () => void;
  resetDemo: () => void;
}

// Demo persistence: everything lives in this browser (no server yet).
// v2: flats re-traced from the plans (33 per floor), so v1 IDs point at different flats
const LS = { status: 'vpark.status.v2', enq: 'vpark.enquiries.v1', views: 'vpark.views.v2' };

function load<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: demo keeps working in memory */
  }
}

// Every open window of the demo (buyer screen, sales console) hears changes instantly.
type Msg =
  | { type: 'status'; id: string; status: Status }
  | { type: 'enquiry'; enquiry: Enquiry }
  | { type: 'views'; views: Record<string, number> }
  | { type: 'reset' };
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('vpark-demo') : null;
const post = (m: Msg) => channel?.postMessage(m);

const startInSales = new URLSearchParams(location.search).has('sales');

export const useStore = create<State>((set, get) => ({
  time: 'day',
  panel: 'start',
  unitIdx: null,
  view: 'orbit',
  hovered: null,
  filters: NO_FILTERS,
  statuses: { ...DEFAULT_STATUSES, ...load<Record<string, Status>>(LS.status, {}) },
  views: load<Record<string, number>>(LS.views, {}),
  enquiries: load<Enquiry[]>(LS.enq, []),
  enquiryOpen: false,
  salesMode: startInSales,
  interacted: false,
  sceneReady: false,
  tour: null,
  sheet: 'peek',

  setTime: (time) => set({ time }),
  setPanel: (panel) => set({ panel, unitIdx: null, view: 'orbit', sheet: 'peek', filters: NO_FILTERS }),
  showHomes: (f) =>
    set({ panel: 'homes', filters: { ...NO_FILTERS, ...f }, unitIdx: null, view: 'orbit', tour: null, sheet: 'peek', interacted: true }),
  selectUnit: (idx) => {
    if (idx === null) return set({ unitIdx: null, view: 'orbit', tour: null, sheet: 'peek', hovered: null });
    const u = UNITS[idx];
    const views = { ...get().views, [u.id]: (get().views[u.id] ?? 0) + 1 };
    save(LS.views, views);
    post({ type: 'views', views });
    set({ unitIdx: idx, view: 'orbit', views, interacted: true, sheet: 'peek', hovered: null });
  },
  setView: (view) => set({ view }),
  setHovered: (hovered) => set({ hovered }),
  setFilters: (f) => set((s) => ({ filters: { ...s.filters, ...f } })),
  setStatus: (id, status) => {
    const statuses = { ...get().statuses, [id]: status };
    save(LS.status, statuses);
    post({ type: 'status', id, status });
    set({ statuses });
  },
  setEnquiryOpen: (enquiryOpen) => set({ enquiryOpen }),
  addEnquiry: (e) => {
    const enquiry: Enquiry = { ...e, id: Math.random().toString(36).slice(2, 9), at: Date.now() };
    const enquiries = [enquiry, ...get().enquiries];
    save(LS.enq, enquiries);
    post({ type: 'enquiry', enquiry });
    set({ enquiries });
  },
  toggleSales: () => set((s) => ({ salesMode: !s.salesMode })),
  markInteracted: () => !get().interacted && set({ interacted: true }),
  openTour: (tour) => set({ tour, interacted: true }),
  closeTour: () => set({ tour: null }),
  setSheet: (sheet) => set({ sheet }),
  back: () => {
    const s = get();
    if (s.enquiryOpen) return set({ enquiryOpen: false });
    if (s.tour) return set({ tour: null });
    if (s.view === 'balcony') return set({ view: 'orbit' });
    if (s.unitIdx !== null) return set({ unitIdx: null, sheet: 'peek' });
    if (s.panel !== 'start') return s.setPanel('start');
  },
  resetDemo: () => {
    Object.values(LS).forEach((k) => localStorage.removeItem(k));
    post({ type: 'reset' });
    set({ statuses: { ...DEFAULT_STATUSES }, enquiries: [], views: {} });
  },
}));

channel?.addEventListener('message', (ev: MessageEvent<Msg>) => {
  const m = ev.data;
  if (m.type === 'status') useStore.setState((s) => ({ statuses: { ...s.statuses, [m.id]: m.status } }));
  if (m.type === 'enquiry') useStore.setState((s) => ({ enquiries: [m.enquiry, ...s.enquiries] }));
  if (m.type === 'views') useStore.setState({ views: m.views });
  if (m.type === 'reset') useStore.setState({ statuses: { ...DEFAULT_STATUSES }, enquiries: [], views: {} });
});
