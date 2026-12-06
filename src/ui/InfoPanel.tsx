import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  LAYOUT_BY_ID,
  PROJECT,
  STATUS_LABEL,
  UNITS,
  UNIT_TYPES,
  ordinal,
  type Status,
  type Unit,
  type UnitType,
} from '../data/project';
import { useStore } from '../store';

export function InfoPanel() {
  const { unitIdx, view } = useStore(useShallow((s) => ({ unitIdx: s.unitIdx, view: s.view })));
  if (view === 'balcony') return null;
  return (
    <aside className="info panel" aria-live="polite">
      {unitIdx !== null ? <UnitCard u={UNITS[unitIdx]} /> : <Overview />}
    </aside>
  );
}

function Overview() {
  const { towerId, floor, statuses, filters, setFilters } = useStore(
    useShallow((s) => ({
      towerId: s.towerId,
      floor: s.floor,
      statuses: s.statuses,
      filters: s.filters,
      setFilters: s.setFilters,
    })),
  );

  let scope: Unit[] = UNITS;
  let title = 'Project overview';
  if (towerId) {
    const l = LAYOUT_BY_ID[towerId];
    scope = floor !== null ? l.byFloor[floor] : l.units;
    title = floor !== null ? `${l.def.name} · ${ordinal(floor)} floor` : l.def.name;
  }
  const count = (type: UnitType | 'all', status?: Status) =>
    scope.filter((u) => (type === 'all' || u.type === type) && (!status || statuses[u.id] === status)).length;

  return (
    <div className="overview">
      <div className="eyebrow">{towerId ? 'Selected' : 'Welcome'}</div>
      <h2>{title}</h2>
      {!towerId && (
        <p className="lede">
          3 towers · Basement + Stilt + Ground + 18 floors · 1 RK &amp; 2 BHK homes on {PROJECT.location}.
        </p>
      )}

      <div className="stats">
        <Stat value={count('all', 'available')} label="Available" tone="available" />
        <Stat value={count('1RK', 'available')} label="1 RK free" />
        <Stat value={count('2BHK', 'available')} label="2 BHK free" />
        <Stat value={count('all')} label="Total flats" />
      </div>

      <div className="eyebrow">Find your home</div>
      <div className="chips" role="group" aria-label="Flat type">
        {(['all', '1RK', '2BHK'] as const).map((t) => (
          <button key={t} className={'chip' + (filters.type === t ? ' on' : '')} onClick={() => setFilters({ type: t })}>
            {t === 'all' ? 'All types' : UNIT_TYPES[t].label}
          </button>
        ))}
        <button
          className={'chip' + (filters.onlyAvailable ? ' on' : '')}
          onClick={() => setFilters({ onlyAvailable: !filters.onlyAvailable })}
          aria-pressed={filters.onlyAvailable}
        >
          Only available
        </button>
      </div>

      <div className="types">
        {Object.values(UNIT_TYPES).map((t) => (
          <div key={t.id} className="type-row">
            <span className="type-name">{t.label}</span>
            <span className="muted">{t.saleableSqft} sq ft saleable</span>
          </div>
        ))}
      </div>

      {!towerId && (
        <>
          <div className="eyebrow">Close to</div>
          <ul className="list">
            {PROJECT.nearby.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          <div className="eyebrow">Amenities</div>
          <div className="tags">
            {PROJECT.amenities.map((a) => (
              <span key={a} className="tag">
                {a}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Stat({ value, label, tone }: { value: number; label: string; tone?: Status }) {
  return (
    <div className={'stat' + (tone ? ' ' + tone : '')}>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

function UnitCard({ u }: { u: Unit }) {
  const { status, salesMode, selectUnit, setView, setEnquiryOpen, setStatus, setTour, views } = useStore(
    useShallow((s) => ({
      status: s.statuses[u.id],
      salesMode: s.salesMode,
      selectUnit: s.selectUnit,
      setView: s.setView,
      setEnquiryOpen: s.setEnquiryOpen,
      setStatus: s.setStatus,
      setTour: s.setTour,
      views: s.views[u.id] ?? 0,
    })),
  );
  const [planOk, setPlanOk] = useState(true);
  const t = UNIT_TYPES[u.type];
  const shareText = `Have a look at flat ${u.id} (${t.label}, ${ordinal(u.floor)} floor) at ${PROJECT.name}, ${PROJECT.location}.`;

  return (
    <div className="unit-card">
      <div className="card-head">
        <div>
          <div className="eyebrow">
            Tower {u.tower} · {ordinal(u.floor)} floor
          </div>
          <h2>Flat {u.id}</h2>
        </div>
        <button className="icon-btn" aria-label="Close flat details" onClick={() => selectUnit(null)}>
          ×
        </button>
      </div>
      <span className={'pill ' + status}>{STATUS_LABEL[status]}</span>

      {salesMode && (
        <div className="sales-box">
          <div className="eyebrow">Sales team · set status</div>
          <div className="chips" role="group" aria-label={`Set status of flat ${u.id}`}>
            {(['available', 'hold', 'booked'] as Status[]).map((s) => (
              <button
                key={s}
                className={'chip status ' + s + (status === s ? ' on' : '')}
                aria-pressed={status === s}
                onClick={() => setStatus(u.id, s)}
              >
                {STATUS_LABEL[s]}
              </button>
            ))}
          </div>
          <div className="muted">Viewed {views} time{views === 1 ? '' : 's'} in this demo</div>
        </div>
      )}

      <dl className="facts">
        <div>
          <dt>Type</dt>
          <dd>{t.label}</dd>
        </div>
        <div>
          <dt>Saleable area</dt>
          <dd>{t.saleableSqft} sq ft</dd>
        </div>
        <div>
          <dt>Facing</dt>
          <dd>{u.facing}</dd>
        </div>
        <div>
          <dt>Price</dt>
          <dd>On request</dd>
        </div>
      </dl>

      <figure className="plan">
        {planOk ? (
          <img src={t.planUrl} alt={`${t.label} floor plan`} loading="lazy" onError={() => setPlanOk(false)} />
        ) : (
          <div className="plan-missing">Plan image unavailable offline</div>
        )}
        <figcaption>{t.label} typical plan · from the builder's website</figcaption>
      </figure>

      <div className="actions">
        <button className="btn primary" onClick={() => setView('balcony')}>
          View from this balcony
        </button>
        {u.type === '2BHK' ? (
          <button className="btn" onClick={() => setTour(true)}>
            Walk through this home · 360°
          </button>
        ) : (
          <button className="btn" disabled title="This demo has the 2 BHK interior only">
            360° walk-through · 2 BHK only in this demo
          </button>
        )}
        <button className="btn" onClick={() => setEnquiryOpen(true)}>
          {status === 'booked' ? 'Tell me if a similar flat opens up' : 'Enquire about this flat'}
        </button>
        <a
          className="btn ghost"
          href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
          target="_blank"
          rel="noreferrer"
        >
          Share on WhatsApp
        </a>
      </div>
    </div>
  );
}
