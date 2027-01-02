import { useShallow } from 'zustand/react/shallow';
import { LAYOUTS, UNITS } from '../data/project';
import { useStore } from '../store';
import { anchors } from '../scene/anchorMap';

const track = (id: string) => (el: HTMLElement | null) => {
  if (el) anchors.set(id, el);
  else anchors.delete(id);
};

/** Name tags over the blocks (the quickest way from the picture to that block's homes) and on the chosen flat. */
export function SceneLabels() {
  const { unitIdx, tower, statuses, panel, showHomes, setFilters } = useStore(
    useShallow((s) => ({
      unitIdx: s.unitIdx,
      tower: s.filters.tower,
      statuses: s.statuses,
      panel: s.panel,
      showHomes: s.showHomes,
      setFilters: s.setFilters,
    })),
  );
  if (unitIdx !== null)
    return (
      <div className="anchor" key="flat" ref={track('flat')} aria-hidden>
        <div className="flat-pin">{UNITS[unitIdx].id}</div>
      </div>
    );
  return LAYOUTS.map(({ def, units }) => {
    const free = units.filter((u) => statuses[u.id] === 'available').length;
    return (
      <div className="anchor" key={def.id} ref={track(def.id)}>
        <button
          className={'tower-tag' + (tower === def.id ? ' on' : '')}
          onClick={() => (panel === 'homes' ? setFilters({ tower: tower === def.id ? 'all' : def.id }) : showHomes({ tower: def.id }))}
        >
          <strong>{def.name}</strong>
          <span>{free} available</span>
        </button>
      </div>
    );
  });
}
