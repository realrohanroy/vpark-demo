import { useEffect, useRef, useState } from 'react';
import { Canvas, addEffect, addTail, useFrame, useThree } from '@react-three/fiber';
import { HalfFloatType, WebGLRenderTarget } from 'three';
import { useStore } from '../store';
import { PLAN_OVERLAY_ENABLED, PlanOverlayBadge } from './PlanOverlay';
import { HIGH } from './quality';
import { Scene } from './Scene';

/** The 3D view. Loaded on its own after the interface (see App), so it is the only way in to three.js from there. */
export default function Stage() {
  const tourOpen = useStore((s) => s.tour !== null);
  const sceneReady = useStore((s) => s.sceneReady);
  const [compiled, setCompiled] = useState(false);
  const [run, setRun] = useState(0); // a lost graphics context starts the view afresh
  const restart = () => {
    setCompiled(false);
    setRun((n) => n + 1);
  };
  return (
    <>
      <Canvas
        key={run}
        className={'scene' + (sceneReady ? ' ready' : '')}
        shadows="percentage" // three.js swaps the default ("soft") for this at the first draw, which would undo the warm-up
        dpr={HIGH ? [1, 1.5] : [1, 1.25]}
        gl={{ antialias: false }} // anti-aliasing happens in the effects chain (multisampled target)
        frameloop={tourOpen || !compiled ? 'never' : 'demand'}
        camera={{ position: [-62, 86, 230], fov: 38, near: 0.5, far: 4000 }}
      >
        <Scene />
        <DrawOnDemand />
        <Warmup onCompiled={() => setCompiled(true)} onRestored={restart} />
      </Canvas>
      {PLAN_OVERLAY_ENABLED && <PlanOverlayBadge />}
    </>
  );
}

/**
 * Nothing in the view moves by itself, so it is drawn only when something changes: a laptop or phone left on the page
 * stays cool. The camera controls and React changes ask for frames themselves; anything else that animates calls
 * `invalidate()` in its useFrame until it is done.
 */
function DrawOnDemand() {
  const clock = useThree((s) => s.clock);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    // the first frame after a pause would otherwise count the whole pause, and the camera would jump
    let idle = true;
    const offTail = addTail(() => {
      idle = true;
    });
    const offEffect = addEffect(() => {
      if (!idle) return;
      idle = false;
      clock.oldTime = performance.now() - 16;
    });
    // labels are placed while drawing, so they need a frame too when a block or flat is chosen
    const offStore = useStore.subscribe(() => invalidate(3));
    return () => {
      offTail();
      offEffect();
      offStore();
    };
  }, [clock, invalidate]);
  return null;
}

/**
 * Prepares every material's drawing program in the background before the first picture; done one by one while drawing,
 * it froze the page for seconds. Also tells the interface when the first picture is up.
 */
function Warmup({ onCompiled, onRestored }: { onCompiled: () => void; onRestored: () => void }) {
  const { gl, scene, camera } = useThree();
  const done = useRef({ onCompiled, onRestored });
  done.current = { onCompiled, onRestored };

  useEffect(() => {
    let live = true;
    const finish = () => {
      if (live) done.current.onCompiled();
      live = false;
    };
    // programs differ between drawing to the screen and into the effects chain; the scene is drawn into the chain
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
    gl.setRenderTarget(target);
    const ready = gl.compileAsync(scene, camera);
    gl.setRenderTarget(null);
    target.dispose();
    ready.then(finish, finish);
    const late = window.setTimeout(finish, 15000); // draw anyway if the browser never reports back
    return () => {
      live = false;
      window.clearTimeout(late);
    };
  }, [gl, scene, camera]);

  useEffect(() => {
    const el = gl.domElement;
    const restored = () => done.current.onRestored();
    el.addEventListener('webglcontextrestored', restored);
    return () => el.removeEventListener('webglcontextrestored', restored);
  }, [gl]);

  const frames = useRef(0);
  useFrame(({ invalidate }) => {
    if (frames.current > 2) return;
    if (++frames.current > 2) useStore.setState({ sceneReady: true });
    invalidate();
  });
  return null;
}
