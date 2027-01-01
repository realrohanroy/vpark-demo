import { useEffect } from 'react';
import { Canvas } from '@react-three/fiber';
import { PLAN_OVERLAY_ENABLED, PlanOverlayBadge } from './scene/PlanOverlay';
import { HIGH } from './scene/quality';
import { Scene } from './scene/Scene';
import { useStore } from './store';
import { InteriorTour } from './tour/InteriorTour';
import { Overlay } from './ui/Overlay';

export default function App() {
  const back = useStore((s) => s.back);
  const tourOpen = useStore((s) => s.tour !== null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [back]);

  return (
    <div className="app">
      <Canvas
        className="scene"
        shadows
        dpr={HIGH ? [1, 1.5] : [1, 1.25]}
        gl={{ antialias: false }} // anti-aliasing happens in the effects chain (multisampled target)
        frameloop={tourOpen ? 'never' : 'always'}
        camera={{ position: [-62, 86, 230], fov: 38, near: 0.5, far: 4000 }}
      >
        <Scene />
      </Canvas>
      {tourOpen && <InteriorTour />}
      <Overlay />
      {PLAN_OVERLAY_ENABLED && <PlanOverlayBadge />}
    </div>
  );
}
