import { useShallow } from 'zustand/react/shallow';
import { PROJECT } from '../data/project';
import { useStore } from '../store';

const EXTERIOR = [
  ['aerial-front-dusk', 'The three towers at dusk'],
  ['swimming-pool', 'Swimming pool'],
  ['porch', 'Entrance porch'],
  ['rooftop', 'Rooftop sports area'],
];
const AMENITIES = [
  ['gymnasium', 'Gymnasium'],
  ['yoga-pilates-studio', 'Yoga & Pilates area'],
  ['kids-play-area', 'Kids play area'],
  ['indoor-games', 'Indoor games'],
  ['multipurpose-hall', 'Multipurpose hall'],
  ['senior-wellness-hub', 'Senior wellness hub'],
];

/** Photos, amenities and location: everything about the project that is not about one flat. */
export function AboutPanel() {
  const { setPanel, showHomes, toggleSales } = useStore(
    useShallow((s) => ({ setPanel: s.setPanel, showHomes: s.showHomes, toggleSales: s.toggleSales })),
  );
  return (
    <section className="about" aria-label="Photos and amenities">
      <div className="drawer-head">
        <h2>Life at {PROJECT.name}</h2>
        <button className="icon-btn" aria-label="Close photos and amenities" onClick={() => setPanel('start')}>
          ×
        </button>
      </div>
      <p className="muted">3 towers, 18 floors, 1 RK and 2 BHK homes on {PROJECT.location}.</p>
      <div className="photos wide">
        {EXTERIOR.map(([f, text]) => (
          <Photo key={f} src={`/vpark/renders/exterior/${f}.jpg`} text={text} />
        ))}
      </div>
      <h3>Amenities</h3>
      <div className="photos">
        {AMENITIES.map(([f, text]) => (
          <Photo key={f} src={`/vpark/renders/amenities/${f}.png`} text={text} />
        ))}
      </div>
      <h3>Close to</h3>
      <ul className="list">
        {PROJECT.nearby.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
      <p className="muted small">Pictures are the builder's renders. RERA No. {PROJECT.rera}</p>
      <button className="btn primary wide" onClick={() => showHomes()}>
        See available homes
      </button>
      <button className="link sales-link" onClick={() => (setPanel('start'), toggleSales())}>
        Sales team console
      </button>
    </section>
  );
}

function Photo({ src, text }: { src: string; text: string }) {
  return (
    <figure>
      <img src={src} alt="" loading="lazy" />
      <figcaption>{text}</figcaption>
    </figure>
  );
}
