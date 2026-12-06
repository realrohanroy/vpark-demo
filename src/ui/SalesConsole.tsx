import { useShallow } from 'zustand/react/shallow';
import { UNITS, UNIT_TYPES } from '../data/project';
import { useStore } from '../store';

const byId = Object.fromEntries(UNITS.map((u) => [u.id, u]));

const fmtWhen = (t: number) =>
  new Date(t).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
// "2026-12-14" -> "14 Dec" (parsed as a local date so it never shifts a day)
const fmtDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

export function SalesConsole() {
  const { enquiries, views, statuses, selectUnit, resetDemo, toggleSales } = useStore(
    useShallow((s) => ({
      enquiries: s.enquiries,
      views: s.views,
      statuses: s.statuses,
      selectUnit: s.selectUnit,
      resetDemo: s.resetDemo,
      toggleSales: s.toggleSales,
    })),
  );
  const topViewed = Object.entries(views)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);
  const booked = Object.values(statuses).filter((s) => s === 'booked').length;
  const hold = Object.values(statuses).filter((s) => s === 'hold').length;

  const openBuyerWindow = () => {
    window.open(location.pathname, 'vpark-buyer', 'width=1280,height=800');
  };

  return (
    <section className="sales panel" aria-label="Sales console">
      <div className="card-head">
        <div>
          <div className="eyebrow">For the builder's sales team</div>
          <h3>Sales console</h3>
        </div>
        <button className="icon-btn" aria-label="Close sales console" onClick={toggleSales}>
          ×
        </button>
      </div>
      <p className="muted small">
        Open any flat and change its status. Every open screen of this demo updates instantly.
      </p>
      <button className="btn" onClick={openBuyerWindow}>
        Open buyer screen in a new window
      </button>

      <div className="sales-kpis">
        <div>
          <strong>{booked}</strong> booked
        </div>
        <div>
          <strong>{hold}</strong> on hold
        </div>
        <div>
          <strong>{enquiries.length}</strong> {enquiries.length === 1 ? 'lead' : 'leads'}
        </div>
      </div>

      <div className="eyebrow">Latest leads</div>
      {enquiries.length === 0 ? (
        <p className="muted small">No enquiries yet. Submit one from any flat card.</p>
      ) : (
        <ul className="leads">
          {enquiries.slice(0, 6).map((e) => (
            <li key={e.id}>
              <div>
                <strong>{e.name}</strong> · {e.phone}
              </div>
              <div className="muted small">
                {e.unitId ? `Flat ${e.unitId}` : 'General'} · {fmtWhen(e.at)}
                {e.visitDate && ` · site visit ${fmtDate(e.visitDate)}`}
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="eyebrow">Most viewed flats</div>
      {topViewed.length === 0 ? (
        <p className="muted small">Views appear here as buyers explore.</p>
      ) : (
        <ol className="viewed">
          {topViewed.map(([id, n]) => (
            <li key={id}>
              <button className="link" onClick={() => selectUnit(byId[id].idx)}>
                {id}
              </button>{' '}
              <span className="muted small">
                {UNIT_TYPES[byId[id].type].label} · {n} view{n === 1 ? '' : 's'}
              </span>
            </li>
          ))}
        </ol>
      )}

      <button className="btn ghost small" onClick={resetDemo}>
        Reset demo data
      </button>
    </section>
  );
}
