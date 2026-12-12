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

export interface Filters {
  type: 'all' | UnitType;
  onlyAvailable: boolean;
}

interface State {
  time: 'day' | 'dusk';
  availability: boolean;
  towerId: TowerId | null;
  floor: number | null;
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
  tourOpen: boolean;
  /** Phones: the details panel is a bottom sheet, peeking (building in view) or full (reading details). */
  sheet: 'peek' | 'full';

  setTime: (t: 'day' | 'dusk') => void;
  toggleAvailability: () => void;
  setTower: (id: TowerId | null) => void;
  setFloor: (f: number | null) => void;
  selectUnit: (idx: number | null) => void;
  setView: (v: 'orbit' | 'balcony') => void;
  setHovered: (idx: number | null) => void;
  setFilters: (f: Partial<Filters>) => void;
  setStatus: (unitId: string, status: Status) => void;
  setEnquiryOpen: (open: boolean) => void;
  addEnquiry: (e: Omit<Enquiry, 'id' | 'at'>) => void;
  toggleSales: () => void;
  markInteracted: () => void;
  setTour: (open: boolean) => void;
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
  availability: false,
  towerId: null,
  floor: null,
  unitIdx: null,
  view: 'orbit',
  hovered: null,
  filters: { type: 'all', onlyAvailable: false },
  statuses: { ...DEFAULT_STATUSES, ...load<Record<string, Status>>(LS.status, {}) },
  views: load<Record<string, number>>(LS.views, {}),
  enquiries: load<Enquiry[]>(LS.enq, []),
  enquiryOpen: false,
  salesMode: startInSales,
  interacted: false,
  tourOpen: false,
  sheet: 'peek',

  setTime: (time) => set({ time }),
  toggleAvailability: () => set((s) => ({ availability: !s.availability })),
  setTower: (towerId) => set({ towerId, floor: null, unitIdx: null, view: 'orbit', interacted: true }),
  setFloor: (floor) => set({ floor, unitIdx: null, view: 'orbit', interacted: true }),
  selectUnit: (idx) => {
    if (idx === null) return set({ unitIdx: null, view: 'orbit', tourOpen: false, sheet: 'peek' });
    const u = UNITS[idx];
    const views = { ...get().views, [u.id]: (get().views[u.id] ?? 0) + 1 };
    save(LS.views, views);
    post({ type: 'views', views });
    set({ unitIdx: idx, towerId: u.tower, floor: u.floor, view: 'orbit', views, interacted: true, sheet: 'full' });
  },
  setView: (view) => set({ view }),
  setHovered: (hovered) => set({ hovered }),
  setFilters: (f) => set((s) => ({ filters: { ...s.filters, ...f }, availability: true })),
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
  setTour: (tourOpen) => set({ tourOpen }),
  setSheet: (sheet) => set({ sheet }),
  back: () => {
    const s = get();
    if (s.enquiryOpen) return set({ enquiryOpen: false });
    if (s.tourOpen) return set({ tourOpen: false });
    if (s.view === 'balcony') return set({ view: 'orbit' });
    if (s.unitIdx !== null) return set({ unitIdx: null, sheet: 'peek' });
    if (s.floor !== null) return set({ floor: null });
    if (s.towerId !== null) return set({ towerId: null });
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
