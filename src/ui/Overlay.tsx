import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { FLOORS, LAYOUTS, PROJECT, STATUS_LABEL, UNITS, UNIT_TYPES, ordinal, type Status } from '../data/project';
import { useStore } from '../store';
import { EnquiryModal } from './EnquiryModal';
import { InfoPanel } from './InfoPanel';
import { TOUCH_QUERY, useMedia } from './media';
import { SalesConsole } from './SalesConsole';

export function Overlay() {
  const { view, salesMode, tourOpen, sheet } = useStore(
    useShallow((s) => ({ view: s.view, salesMode: s.salesMode, tourOpen: s.tourOpen, sheet: s.sheet })),
  );
  const col = useRef<HTMLDivElement>(null);
  // a sheet that folds back down starts again from its top
  useEffect(() => {
    if (sheet === 'peek' && col.current) col.current.scrollTop = 0;
  }, [sheet]);
  if (tourOpen)
    return (
      <div className="overlay">
        <EnquiryModal />
      </div>
    );
  return (
    <div className={'overlay sheet-' + sheet}>
      <Brand />
      <Controls />
      {view === 'balcony' ? <BalconyBar /> : <Navigator />}
      <div ref={col} className={'right-col ' + sheet}>
        {(view !== 'balcony' || salesMode) && <SheetHandle />}
        <InfoPanel />
        {salesMode && <SalesConsole />}
      </div>
      <Legend />
      <Hint />
      <Tooltip />
      <EnquiryModal />
    </div>
  );
}

function Brand() {
  return (
    <header className="brand panel">
      <div className="brand-name">{PROJECT.name}</div>
      <div className="brand-sub">
        by {PROJECT.builder} · {PROJECT.location}
      </div>
    </header>
  );
}

function Controls() {
  const { time, availability, salesMode, setTime, toggleAvailability, toggleSales } = useStore(
    useShallow((s) => ({
      time: s.time,
      availability: s.availability,
      salesMode: s.salesMode,
      setTime: s.setTime,
      toggleAvailability: s.toggleAvailability,
      toggleSales: s.toggleSales,
    })),
  );
  return (
    <div className="controls">
      <div className="segmented panel" role="group" aria-label="Time of day">
        <button className={time === 'day' ? 'on' : ''} aria-label="Day" aria-pressed={time === 'day'} onClick={() => setTime('day')}>
          <span className="lbl-long">Day</span>
          <SunIcon />
        </button>
        <button className={time === 'dusk' ? 'on' : ''} aria-label="Dusk" aria-pressed={time === 'dusk'} onClick={() => setTime('dusk')}>
          <span className="lbl-long">Dusk</span>
          <MoonIcon />
        </button>
      </div>
      <button className={'panel chip-btn' + (availability ? ' on' : '')} onClick={toggleAvailability} aria-pressed={availability}>
        <span className="dot-row">
          <i className="dot available" />
          <i className="dot hold" />
          <i className="dot booked" />
        </span>
        <span className="lbl-long">Availability</span>
        <span className="lbl-short" aria-hidden>
          Status
        </span>
      </button>
      <button
        className={'panel chip-btn' + (salesMode ? ' on' : '')}
        onClick={toggleSales}
        aria-pressed={salesMode}
        aria-label="Sales console"
      >
        <span className="lbl-long">Sales console</span>
        <span className="lbl-short" aria-hidden>
          Sales
        </span>
      </button>
    </div>
  );
}

const SunIcon = () => (
  <svg className="lbl-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden>
    <circle cx="12" cy="12" r="4.2" fill="currentColor" />
    <g stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7" />
    </g>
  </svg>
);
const MoonIcon = () => (
  <svg className="lbl-icon" viewBox="0 0 24 24" width="16" height="16" aria-hidden>
    <path d="M20.2 14.6A8.5 8.5 0 0 1 9.4 3.8a8.5 8.5 0 1 0 10.8 10.8Z" fill="currentColor" />
  </svg>
);

/** Phones: grab bar on top of the details sheet. Tap to open or fold it, or swipe it up and down. */
function SheetHandle() {
  const { sheet, setSheet } = useStore(useShallow((s) => ({ sheet: s.sheet, setSheet: s.setSheet })));
  const drag = useRef<{ y0: number; dy: number } | null>(null);
  const full = sheet === 'full';
  return (
    <button
      className="sheet-handle"
      aria-expanded={full}
      aria-label={full ? 'Show less, see the building' : 'Show more details'}
      onPointerDown={(e: ReactPointerEvent) => (drag.current = { y0: e.clientY, dy: 0 })}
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

function Navigator() {
  const { towerId, floor, unitIdx, statuses, setTower, setFloor, selectUnit } = useStore(
    useShallow((s) => ({
      towerId: s.towerId,
      floor: s.floor,
      unitIdx: s.unitIdx,
      statuses: s.statuses,
      setTower: s.setTower,
      setFloor: s.setFloor,
      selectUnit: s.selectUnit,
    })),
  );
  const layout = LAYOUTS.find((l) => l.def.id === towerId);
  const floorsDesc = Array.from({ length: FLOORS }, (_, i) => FLOORS - i);

  return (
    <nav className="navigator panel" aria-label="Choose block and floor">
      <div className="eyebrow">Choose a block</div>
      <div className="tower-tabs">
        {LAYOUTS.map((l) => {
          const avail = l.units.filter((u) => statuses[u.id] === 'available').length;
          return (
            <button
              key={l.def.id}
              className={'tower-tab' + (towerId === l.def.id ? ' on' : '')}
              aria-label={`${l.def.name}, ${avail} flats available`}
              aria-pressed={towerId === l.def.id}
              onClick={() => setTower(towerId === l.def.id ? null : l.def.id)}
            >
              <span className="tower-letter">{l.def.id}</span>
              <span className="tower-avail">{avail} available</span>
            </button>
          );
        })}
      </div>

      {layout ? (
        <>
          <div className="eyebrow floors-head">
            <span>Floors · {layout.def.name}</span>
            <span className="muted">tap a square to pick a flat</span>
          </div>
          <div className="floors">
            {floorsDesc.map((f) => {
              const units = layout.byFloor[f];
              const avail = units.filter((u) => statuses[u.id] === 'available').length;
              return (
                <div
                  key={f}
                  role="button"
                  tabIndex={0}
                  className={'floor-row' + (floor === f ? ' on' : '')}
                  aria-label={`${ordinal(f)} floor, ${avail} of ${units.length} available`}
                  aria-pressed={floor === f}
                  onClick={() => setFloor(floor === f ? null : f)}
                  onKeyDown={(e) => e.key === 'Enter' && setFloor(floor === f ? null : f)}
                >
                  <span className="floor-no">{f}</span>
                  <span className="cells">
                    {units.map((u) => (
                      <i
                        key={u.id}
                        title={`${u.id} · ${UNIT_TYPES[u.type].label} · ${STATUS_LABEL[statuses[u.id]]}`}
                        className={`cell ${statuses[u.id]}${u.type === '2BHK' ? ' wide' : ''}${unitIdx === u.idx ? ' sel' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          selectUnit(u.idx);
                        }}
                      />
                    ))}
                  </span>
                  <span className="floor-avail">{avail}</span>
                </div>
              );
            })}
          </div>
          <div className="floor-foot muted">Ground floor: club · Stilt: parking · Basement: parking</div>
        </>
      ) : (
        <p className="muted nav-help">Pick a block, or click any flat on the building.</p>
      )}
    </nav>
  );
}

function BalconyBar() {
  const { unitIdx, setView } = useStore(useShallow((s) => ({ unitIdx: s.unitIdx, setView: s.setView })));
  if (unitIdx === null) return null;
  const u = UNITS[unitIdx];
  return (
    <div className="balcony-bar panel">
      <div>
        <div className="eyebrow">View from the balcony</div>
        <div className="balcony-title">
          Flat {u.id} · {ordinal(u.floor)} floor · faces {u.facing}
        </div>
        <div className="muted">Drag to look around. The surroundings are a simplified model.</div>
      </div>
      <button className="btn" onClick={() => setView('orbit')}>
        ← Back to building
      </button>
    </div>
  );
}

function Legend() {
  const statuses: Status[] = ['available', 'hold', 'booked'];
  return (
    <footer className="legend">
      <div className="legend-keys panel">
        {statuses.map((s) => (
          <span key={s}>
            <i className={'dot ' + s} /> {STATUS_LABEL[s]}
          </span>
        ))}
      </div>
      <div className="disclaimer">
        Concept demo, not an official {PROJECT.builder} product. Building shape, flat layout and availability are
        placeholders. RERA No. {PROJECT.rera}
      </div>
    </footer>
  );
}

function Hint() {
  const interacted = useStore((s) => s.interacted);
  const touch = useMedia(TOUCH_QUERY);
  return (
    <div className={'hint' + (interacted ? ' gone' : '')}>
      {touch
        ? 'Drag to orbit · Pinch to zoom · Tap any flat'
        : 'Drag to orbit · Scroll to zoom · Click any flat · Esc to go back'}
    </div>
  );
}

function Tooltip() {
  const { hovered, statuses } = useStore(useShallow((s) => ({ hovered: s.hovered, statuses: s.statuses })));
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (ref.current) ref.current.style.transform = `translate(${e.clientX + 16}px, ${e.clientY + 16}px)`;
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
          <span className={'pill sm ' + statuses[u.id]}>{STATUS_LABEL[statuses[u.id]]}</span>
        </>
      )}
    </div>
  );
}
