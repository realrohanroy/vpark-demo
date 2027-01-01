import { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { FLOORS, LAYOUTS, LAYOUT_BY_ID, STATUS_LABEL, UNIT_TYPES, ordinal, type Status, type Unit } from '../data/project';
import { useStore, type Filters } from '../store';
import { LEVELS, findHomes } from './homes';

const PAGE = 30;
/** Opening a flat closes the list; coming back finds it as it was left. */
const left = { view: 'list' as 'list' | 'chart', topFirst: true, shown: PAGE, scroll: 0, filters: '' };

/** Step 2: narrow the homes down with live counts, then pick one from the list or the floor chart. */
export function HomesPanel() {
  const { filters, statuses, setFilters, setPanel } = useStore(
    useShallow((s) => ({ filters: s.filters, statuses: s.statuses, setFilters: s.setFilters, setPanel: s.setPanel })),
  );
  const [view, setViewState] = useState(left.view);
  const setView = (v: typeof view) => setViewState((left.view = v));
  const box = useRef<HTMLElement>(null);
  const key = JSON.stringify(filters);
  if (left.filters !== key) Object.assign(left, { shown: PAGE, scroll: 0, filters: key });
  useEffect(() => {
    const el = box.current!.parentElement!;
    el.scrollTop = left.scroll;
    const onScroll = () => void (left.scroll = el.scrollTop);
    el.addEventListener('scroll', onScroll);
    return () => el.removeEventListener('scroll', onScroll);
  }, []);
  const homes = useMemo(() => findHomes(filters, statuses), [filters, statuses]);
  const count = (f: Partial<Filters>) => findHomes({ ...filters, ...f }, statuses).length;

  return (
    <section ref={box} className="homes" aria-label="Find a home">
      <div className="drawer-head">
        <h2 aria-live="polite">
          {homes.length} {filters.onlyAvailable ? 'available ' : ''}
          {homes.length === 1 ? 'home' : 'homes'}
        </h2>
        <button className="icon-btn" aria-label="Close the list" onClick={() => setPanel('start')}>
          ×
        </button>
      </div>

      <div className="filters">
        <Choice
          label="Type"
          value={filters.type}
          options={[
            ['all', 'Any'],
            ['1RK', UNIT_TYPES['1RK'].label],
            ['2BHK', UNIT_TYPES['2BHK'].label],
          ]}
          count={(type) => count({ type })}
          onPick={(type) => setFilters({ type })}
        />
        <Choice
          label="Block"
          value={filters.tower}
          options={[['all', 'Any'], ...LAYOUTS.map((l): [Filters['tower'], string] => [l.def.id, l.def.id])]}
          count={(tower) => count({ tower })}
          onPick={(tower) => setFilters({ tower })}
        />
        <Choice
          label="Floor"
          value={filters.level}
          options={[
            ['all', 'Any'],
            ['low', '1–6'],
            ['mid', '7–12'],
            ['high', '13–18'],
          ]}
          count={(level) => count({ level })}
          onPick={(level) => setFilters({ level })}
        />
      </div>

      <div className="list-bar">
        <label className="check">
          <input type="checkbox" checked={!filters.onlyAvailable} onChange={(e) => setFilters({ onlyAvailable: !e.target.checked })} />
          Show booked and on hold too
        </label>
        <div className="segmented mini" role="group" aria-label="Show as">
          <button className={view === 'list' ? 'on' : ''} aria-pressed={view === 'list'} onClick={() => setView('list')}>
            List
          </button>
          <button className={view === 'chart' ? 'on' : ''} aria-pressed={view === 'chart'} onClick={() => setView('chart')}>
            Floor chart
          </button>
        </div>
      </div>

      {view === 'chart' ? (
        <FloorChart matches={homes} />
      ) : homes.length ? (
        <HomeList key={key} homes={homes} statuses={statuses} />
      ) : (
        <NoHomes count={count} />
      )}
    </section>
  );
}

/** One question, a few answers, and how many homes each answer leaves. */
function Choice<T extends string>(p: {
  label: string;
  value: T;
  options: [T, string][];
  count: (v: T) => number;
  onPick: (v: T) => void;
}) {
  return (
    <div className="choice" role="group" aria-label={p.label}>
      <span className="choice-label">{p.label}</span>
      <div className="choice-row">
        {p.options.map(([v, text]) => {
          const n = p.count(v);
          const on = p.value === v;
          return (
            <button key={v} className={'opt' + (on ? ' on' : '')} aria-pressed={on} disabled={n === 0 && !on} onClick={() => p.onPick(v)}>
              <span>{text}</span>
              <small>{n}</small>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function HomeList({ homes, statuses }: { homes: Unit[]; statuses: Record<string, Status> }) {
  const [topFirst, setTopFirst] = useState(left.topFirst);
  const [shown, setShown] = useState(left.shown);
  const sorted = useMemo(
    () => [...homes].sort((a, b) => (topFirst ? b.floor - a.floor : a.floor - b.floor) || a.idx - b.idx),
    [homes, topFirst],
  );
  return (
    <>
      <button className="link sort" onClick={() => setTopFirst((left.topFirst = !topFirst))}>
        {topFirst ? 'Highest floors first' : 'Lowest floors first'} ⇅
      </button>
      <ul className="home-list">
        {sorted.slice(0, shown).map((u) => (
          <HomeRow key={u.id} u={u} status={statuses[u.id]} />
        ))}
      </ul>
      {sorted.length > shown && (
        <button className="btn more" onClick={() => setShown((left.shown = shown + PAGE))}>
          Show {Math.min(PAGE, sorted.length - shown)} more
        </button>
      )}
    </>
  );
}

/** A home as one big target. Pointing at it lights the flat up on the building. */
export function HomeRow({ u, status }: { u: Unit; status: Status }) {
  const { selectUnit, setHovered } = useStore(useShallow((s) => ({ selectUnit: s.selectUnit, setHovered: s.setHovered })));
  const t = UNIT_TYPES[u.type];
  return (
    <li>
      <button
        className="home-row"
        onClick={() => selectUnit(u.idx)}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setHovered(u.idx)}
        onPointerLeave={() => setHovered(null)}
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && setHovered(u.idx)}
        onBlur={() => setHovered(null)}
      >
        <span className="home-id">{u.id}</span>
        <span className="home-info">
          <strong>
            {t.label} · {ordinal(u.floor)} floor
          </strong>
          <span>
            {Math.round(t.saleableSqft).toLocaleString('en-IN')} sq ft · faces {u.facing}
          </span>
        </span>
        {status === 'available' ? <Chevron /> : <span className={'pill ' + status}>{STATUS_LABEL[status]}</span>}
      </button>
    </li>
  );
}
const Chevron = () => (
  <svg className="chev" viewBox="0 0 24 24" width="18" height="18" aria-hidden>
    <path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** Never a dead end: offer the single change that brings homes back. */
function NoHomes({ count }: { count: (f: Partial<Filters>) => number }) {
  const { setFilters, showHomes } = useStore(useShallow((s) => ({ setFilters: s.setFilters, showHomes: s.showHomes })));
  const fixes: [string, Partial<Filters>][] = [
    ['Any floor', { level: 'all' }],
    ['Any block', { tower: 'all' }],
    ['Any home type', { type: 'all' }],
  ];
  const useful = fixes.map(([text, f]) => ({ text, f, n: count(f) })).filter((x) => x.n > 0);
  return (
    <div className="no-homes">
      <p>No home matches all of this. Try:</p>
      {useful.map((x) => (
        <button key={x.text} className="btn" onClick={() => setFilters(x.f)}>
          {x.text} · {x.n} {x.n === 1 ? 'home' : 'homes'}
        </button>
      ))}
      {!useful.length && (
        <button className="btn" onClick={() => showHomes()}>
          Clear all filters
        </button>
      )}
    </div>
  );
}

/** One side of one block, floor by floor. Status shows as colour, pattern and label, never colour alone. */
function FloorChart({ matches }: { matches: Unit[] }) {
  const { filters, statuses, setFilters, selectUnit, setHovered } = useStore(
    useShallow((s) => ({
      filters: s.filters,
      statuses: s.statuses,
      setFilters: s.setFilters,
      selectUnit: s.selectUnit,
      setHovered: s.setHovered,
    })),
  );
  const [picked, setSide] = useState('South');
  if (filters.tower === 'all')
    return (
      <div className="no-homes">
        <p>Pick a block to see it floor by floor:</p>
        {LAYOUTS.map((l) => (
          <button key={l.def.id} className="btn" onClick={() => setFilters({ tower: l.def.id })}>
            {l.def.name}
          </button>
        ))}
      </div>
    );
  const l = LAYOUT_BY_ID[filters.tower];
  const sides = [...new Set(l.byFloor[1].map((u) => u.facing))];
  const side = sides.includes(picked) ? picked : sides[0];
  const hit = new Set(matches.map((u) => u.idx));
  const floors = Array.from({ length: FLOORS }, (_, i) => FLOORS - i).filter(
    (f) => filters.level === 'all' || (f >= LEVELS[filters.level].from && f <= LEVELS[filters.level].to),
  );
  return (
    <div className="chart">
      <div className="segmented mini" role="group" aria-label="Side of the block">
        {sides.map((sd) => (
          <button key={sd} className={side === sd ? 'on' : ''} aria-pressed={side === sd} onClick={() => setSide(sd)}>
            Faces {sd}
          </button>
        ))}
      </div>
      <StatusKey />
      {floors.map((f) => (
        <div key={f} className="chart-row">
          <span className="chart-floor">{f}</span>
          {!l.byFloor[f].some((u) => u.facing === side) && <span className="muted small">Roof terrace</span>}
          {l.byFloor[f]
            .filter((u) => u.facing === side)
            .map((u) => (
              <button
                key={u.id}
                className={`cell ${statuses[u.id]}${u.type === '2BHK' ? ' wide' : ''}${hit.has(u.idx) ? '' : ' off'}`}
                aria-label={`${u.id}, ${UNIT_TYPES[u.type].label}, ${STATUS_LABEL[statuses[u.id]]}`}
                onClick={() => selectUnit(u.idx)}
                onPointerEnter={(e) => e.pointerType === 'mouse' && setHovered(u.idx)}
                onPointerLeave={() => setHovered(null)}
              >
                {String(u.slotNo).padStart(2, '0')}
              </button>
            ))}
        </div>
      ))}
      <p className="muted small">
        Every home in this block is a {UNIT_TYPES[l.units[0].type].label}. Floor 12, box 07 is flat {filters.tower}-1207.
      </p>
    </div>
  );
}

export function StatusKey() {
  return (
    <div className="status-key">
      {(['available', 'hold', 'booked'] as Status[]).map((s) => (
        <span key={s}>
          <i className={'cell ' + s} aria-hidden /> {STATUS_LABEL[s]}
        </span>
      ))}
    </div>
  );
}
