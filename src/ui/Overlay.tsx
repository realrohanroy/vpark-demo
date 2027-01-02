import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { PROJECT, STATUS_LABEL, UNITS, UNIT_TYPES, ordinal, type UnitType } from '../data/project';
import { useStore } from '../store';
import { AboutPanel } from './AboutPanel';
import { EnquiryModal } from './EnquiryModal';
import { FlatCard } from './FlatCard';
import { HomesPanel } from './HomesPanel';
import { PHONE_QUERY, TOUCH_QUERY, useMedia } from './media';
import { THUMB, WalkIcon } from './shared';
import { SalesConsole } from './SalesConsole';
import { SceneLabels } from './SceneLabels';

/**
 * The building is the hero. Around it there is a thin top bar and ONE working surface:
 * the start bar, then a single drawer (homes list, one flat, or photos). On phones the drawer is a bottom sheet.
 */
export function Overlay() {
  const { view, panel, unitIdx, salesMode, touring } = useStore(
    useShallow((s) => ({ view: s.view, panel: s.panel, unitIdx: s.unitIdx, salesMode: s.salesMode, touring: s.tour !== null })),
  );
  const phone = useMedia(PHONE_QUERY);
  if (touring)
    return (
      <div className="overlay">
        <EnquiryModal />
      </div>
    );
  const balcony = view === 'balcony' && unitIdx !== null;
  const drawer = !balcony && (unitIdx !== null || panel !== 'start');
  return (
    <div className={'overlay' + (drawer ? ' has-drawer' : '')}>
      {!balcony && <SceneLabels />}
      {balcony ? <BalconyBar /> : <TopBar />}
      {drawer && (
        <Drawer key={unitIdx ?? panel}>
          {unitIdx !== null ? <FlatCard u={UNITS[unitIdx]} /> : panel === 'homes' ? <HomesPanel /> : <AboutPanel />}
        </Drawer>
      )}
      {salesMode && !(phone && (drawer || balcony)) && (
        <div className="sales-col" data-cover="left">
          <SalesConsole />
        </div>
      )}
      {!drawer && !balcony && !(phone && salesMode) && <StartBar />}
      <Foot />
      <Tooltip />
      <EnquiryModal />
    </div>
  );
}

function TopBar() {
  const { time, panel, salesMode, setTime, setPanel, toggleSales } = useStore(
    useShallow((s) => ({
      time: s.time,
      panel: s.panel,
      salesMode: s.salesMode,
      setTime: s.setTime,
      setPanel: s.setPanel,
      toggleSales: s.toggleSales,
    })),
  );
  return (
    <header className="topbar" data-cover="top">
      <button className="brand panel" aria-label={`${PROJECT.name}, back to the start`} onClick={() => setPanel('start')}>
        <span className="brand-name">{PROJECT.name}</span>
        <span className="brand-sub">{PROJECT.location}</span>
      </button>
      <div className="controls">
        <button className={'panel chip-btn' + (panel === 'about' ? ' on' : '')} aria-pressed={panel === 'about'} onClick={() => setPanel(panel === 'about' ? 'start' : 'about')}>
          Photos<span className="lbl-long"> &amp; amenities</span>
        </button>
        <div className="segmented panel" role="group" aria-label="Time of day">
          <button className={time === 'day' ? 'on' : ''} aria-label="Day" title="Day" aria-pressed={time === 'day'} onClick={() => setTime('day')}>
            <SunIcon />
          </button>
          <button className={time === 'dusk' ? 'on' : ''} aria-label="Dusk" title="Dusk" aria-pressed={time === 'dusk'} onClick={() => setTime('dusk')}>
            <MoonIcon />
          </button>
        </div>
        <button className={'panel chip-btn sales-btn' + (salesMode ? ' on' : '')} onClick={toggleSales} aria-pressed={salesMode}>
          Sales team
        </button>
      </div>
    </header>
  );
}

/** Step 1: which kind of home? Each answer shows a picture, the size and how many are left. */
function StartBar() {
  const { statuses, showHomes, openTour } = useStore(
    useShallow((s) => ({ statuses: s.statuses, showHomes: s.showHomes, openTour: s.openTour })),
  );
  const free = (t?: UnitType) => UNITS.filter((u) => (!t || u.type === t) && statuses[u.id] === 'available').length;
  return (
    <section className="start" aria-label="Find your home" data-cover="bottom">
      <Hint />
      <div className="start-panel panel">
        <div className="start-intro">
          <h1>Find your home at {PROJECT.name}</h1>
          <p>
            <strong>{free()}</strong> of {UNITS.length} homes available <span className="sample">sample data</span>
          </p>
          <button className="btn primary" onClick={() => showHomes()}>
            See available homes
          </button>
        </div>
        {(['2BHK', '1RK'] as const).map((id) => {
          const t = UNIT_TYPES[id];
          return (
            <div key={id} className="type-card">
              <button className="type-shot" onClick={() => openTour(id)}>
                <img src={THUMB[id]} alt={`Inside a ${t.label} home`} />
                <span className="shot-cta">
                  <WalkIcon /> Walk inside
                </span>
              </button>
              <button className="type-pick" onClick={() => showHomes({ type: id })}>
                <strong>{t.label}</strong>
                <span>{Math.round(t.saleableSqft).toLocaleString('en-IN')} sq ft</span>
                <em>{free(id)} available →</em>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Drawer({ children }: { children: React.ReactNode }) {
  const sheet = useStore((s) => s.sheet);
  const ref = useRef<HTMLDivElement>(null);
  // a sheet that folds back down starts again from its top
  useEffect(() => {
    if (sheet === 'peek' && ref.current) ref.current.scrollTop = 0;
  }, [sheet]);
  return (
    <aside className={'drawer panel ' + sheet} data-cover="right">
      <SheetHandle />
      <div className="drawer-body" ref={ref}>
        {children}
      </div>
    </aside>
  );
}

/** Phones: grab bar on top of the sheet. Tap to open or fold it, or swipe it up and down. */
function SheetHandle() {
  const { sheet, setSheet } = useStore(useShallow((s) => ({ sheet: s.sheet, setSheet: s.setSheet })));
  const drag = useRef<{ y0: number; dy: number } | null>(null);
  const full = sheet === 'full';
  return (
    <button
      className="sheet-handle"
      aria-expanded={full}
      aria-label={full ? 'Show less, see the building' : 'Show more'}
      onPointerDown={(e: ReactPointerEvent) => {
        drag.current = { y0: e.clientY, dy: 0 };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerUp={(e: ReactPointerEvent) => drag.current && (drag.current.dy = e.clientY - drag.current.y0)}
      onClick={() => {
        const dy = drag.current?.dy ?? 0;
        drag.current = null;
        if (dy < -16) setSheet('full');
        else if (dy > 16) setSheet('peek');
        else setSheet(full ? 'peek' : 'full');
      }}
    >
      <span className="grabber" />
    </button>
  );
}

const SunIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
    <circle cx="12" cy="12" r="4.2" fill="currentColor" />
    <g stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7" />
    </g>
  </svg>
);
const MoonIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
    <path d="M20.2 14.6A8.5 8.5 0 0 1 9.4 3.8a8.5 8.5 0 1 0 10.8 10.8Z" fill="currentColor" />
  </svg>
);

function BalconyBar() {
  const { unitIdx, setView } = useStore(useShallow((s) => ({ unitIdx: s.unitIdx, setView: s.setView })));
  if (unitIdx === null) return null;
  const u = UNITS[unitIdx];
  return (
    <div className="balcony-bar panel" data-cover="top">
      <button className="btn" onClick={() => setView('orbit')}>
        ← Back to the flat
      </button>
      <div>
        <div className="balcony-title">
          Balcony view from {u.id}, {ordinal(u.floor)} floor, facing {u.facing}
        </div>
        <div className="muted small">Drag to look around. The surroundings are a simplified model.</div>
      </div>
    </div>
  );
}

function Foot() {
  return (
    <footer className="disclaimer">
      Concept demo, not an official {PROJECT.builder} product. Sizes approximate, availability is sample data. RERA
      No. {PROJECT.rera}
    </footer>
  );
}

function Hint() {
  const interacted = useStore((s) => s.interacted);
  const sceneReady = useStore((s) => s.sceneReady);
  const touch = useMedia(TOUCH_QUERY);
  if (!sceneReady) return <div className="hint" role="status">Loading the 3D view…</div>;
  return (
    <div className={'hint' + (interacted ? ' gone' : '')}>
      {touch ? 'Drag to turn the building. Tap any flat to open it.' : 'Drag to turn the building. Click any flat to open it.'}
    </div>
  );
}

function Tooltip() {
  const { hovered, statuses } = useStore(useShallow((s) => ({ hovered: s.hovered, statuses: s.statuses })));
  const ref = useRef<HTMLDivElement>(null);
  const overScene = useRef(false);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      overScene.current = e.target instanceof HTMLCanvasElement; // rows in the list say all this already
      if (ref.current) {
        ref.current.style.transform = `translate(${e.clientX + 16}px, ${e.clientY + 16}px)`;
        ref.current.style.visibility = overScene.current ? 'visible' : 'hidden';
      }
    };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, []);
  const u = hovered !== null ? UNITS[hovered] : null;
  return (
    <div ref={ref} className={'tooltip' + (u ? ' show' : '')} aria-hidden>
      {u && (
        <>
          <strong>{u.id}</strong> · {UNIT_TYPES[u.type].label} · {ordinal(u.floor)} floor
          <span className={'pill ' + statuses[u.id]}>{STATUS_LABEL[statuses[u.id]]}</span>
        </>
      )}
    </div>
  );
}
