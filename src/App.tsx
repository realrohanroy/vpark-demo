import { Suspense, lazy, useEffect, type ComponentType } from 'react';
import { useStore } from './store';
import { LoadFailed } from './ui/LoadFailed';
import { Overlay } from './ui/Overlay';

/*
 * The text and buttons come first; the 3D view (three.js and everything drawn with it) is a download of its own that
 * starts right away and fades in when ready. The walk-through is fetched once the view stands, ready for the click.
 */
const orFailed = (load: Promise<{ default: ComponentType }>) => load.catch(() => ({ default: LoadFailed }));
const stage = orFailed(import('./scene/Stage'));
const Stage = lazy(() => stage);
let tour: ReturnType<typeof orFailed> | null = null;
const loadTour = () => (tour ??= orFailed(import('./tour/InteriorTour').then((m) => ({ default: m.InteriorTour }))));
const InteriorTour = lazy(loadTour);

export default function App() {
  const back = useStore((s) => s.back);
  const tourOpen = useStore((s) => s.tour !== null);
  const sceneReady = useStore((s) => s.sceneReady);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [back]);
  useEffect(() => {
    if (!sceneReady) return;
    const id = window.setTimeout(loadTour, 1500);
    return () => window.clearTimeout(id);
  }, [sceneReady]);

  return (
    <div className="app">
      <Suspense fallback={null}>
        <Stage />
      </Suspense>
      {tourOpen && (
        <Suspense fallback={<div className="tour tour-opening" role="status">Opening the home…</div>}>
          <InteriorTour />
        </Suspense>
      )}
      <Overlay />
    </div>
  );
}
