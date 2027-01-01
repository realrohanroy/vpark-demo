import { useShallow } from 'zustand/react/shallow';
import { PROJECT, STATUS_LABEL, UNIT_TYPES, ordinal, type Status, type Unit } from '../data/project';
import { useStore } from '../store';
import { HomeRow } from './HomesPanel';
import { findHomes, similarHomes } from './homes';
import { THUMB, WalkIcon } from './shared';

/** Step 3: one flat. Picture first, then the facts, the plan, and one clear next step. */
export function FlatCard({ u }: { u: Unit }) {
  const { status, statuses, filters, panel, salesMode, views, selectUnit, setView, setEnquiryOpen, setStatus, openTour } = useStore(
    useShallow((s) => ({
      status: s.statuses[u.id],
      statuses: s.statuses,
      filters: s.filters,
      panel: s.panel,
      salesMode: s.salesMode,
      views: s.views[u.id] ?? 0,
      selectUnit: s.selectUnit,
      setView: s.setView,
      setEnquiryOpen: s.setEnquiryOpen,
      setStatus: s.setStatus,
      openTour: s.openTour,
    })),
  );
  const t = UNIT_TYPES[u.type];
  const shareText = `Have a look at flat ${u.id} (${t.label}, ${ordinal(u.floor)} floor) at ${PROJECT.name}, ${PROJECT.location}.`;
  const fromList = panel === 'homes';

  return (
    <article className="flat" aria-label={`Flat ${u.id}`}>
      <div className="drawer-head">
        <div>
          {fromList && (
            <button className="link" onClick={() => selectUnit(null)}>
              ← Back to {findHomes(filters, statuses).length} homes
            </button>
          )}
          <h2>
            Flat {u.id} <span className={'pill ' + status}>{STATUS_LABEL[status]}</span>
          </h2>
        </div>
        {!fromList && (
          <button className="icon-btn" aria-label="Close flat details" onClick={() => selectUnit(null)}>
            ×
          </button>
        )}
      </div>

      <button className="shot" onClick={() => openTour(u.type)}>
        <img src={THUMB[u.type]} alt={`Inside a ${t.label} home at ${PROJECT.name}`} />
        <span className="shot-cta">
          <WalkIcon /> Walk inside in 360°
        </span>
      </button>

      <dl className="facts">
        <div>
          <dt>Home</dt>
          <dd>{t.label}</dd>
        </div>
        <div>
          <dt>Saleable area</dt>
          <dd>{Math.round(t.saleableSqft).toLocaleString('en-IN')} sq ft</dd>
        </div>
        <div>
          <dt>Floor</dt>
          <dd>
            {ordinal(u.floor)} <small>of 18</small>
          </dd>
        </div>
        <div>
          <dt>Faces</dt>
          <dd>{u.facing}</dd>
        </div>
      </dl>

      {salesMode && (
        <div className="sales-box">
          <div className="eyebrow">Sales team: set status</div>
          <div className="chips" role="group" aria-label={`Set status of flat ${u.id}`}>
            {(['available', 'hold', 'booked'] as Status[]).map((s) => (
              <button key={s} className={'chip status ' + s + (status === s ? ' on' : '')} aria-pressed={status === s} onClick={() => setStatus(u.id, s)}>
                {STATUS_LABEL[s]}
              </button>
            ))}
          </div>
          <div className="muted small">
            Opened {views} time{views === 1 ? '' : 's'} in this demo
          </div>
        </div>
      )}

      {status !== 'available' && (
        <div className="similar">
          <div className="eyebrow">Similar homes you can still get</div>
          <ul className="home-list">
            {similarHomes(u, statuses).map((v) => (
              <HomeRow key={v.id} u={v} status="available" />
            ))}
          </ul>
        </div>
      )}

      <button className="btn wide" onClick={() => setView('balcony')}>
        See the view from this balcony
      </button>

      <figure className="plan">
        <figcaption>
          <strong>Floor plan</strong> Typical {t.label}, from the builder's website
        </figcaption>
        <a href={t.planUrl} target="_blank" rel="noreferrer" aria-label={`Open the ${t.label} floor plan full size`}>
          <img src={t.planUrl} alt={`${t.label} floor plan`} loading="lazy" />
        </a>
      </figure>

      <div className="flat-foot">
        <div className="price">
          <small>Price</small>
          <strong>On request</strong>
        </div>
        <button className="btn cta" onClick={() => setEnquiryOpen(true)}>
          {status === 'booked' ? 'Ask for similar' : 'Book a site visit'}
        </button>
        <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer">
          Share<span className="sr-only"> on WhatsApp</span>
        </a>
      </div>
    </article>
  );
}
