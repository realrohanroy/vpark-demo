import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import {
  BackSide,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  PerspectiveCamera,
  Vector3,
  type DirectionalLight,
  type Texture,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EYE, type TourNode } from '../data/plans';
import { HAZE, SkyDome } from '../scene/SkyDome';
import { fitFov } from '../ui/media';
import { Interior } from './Interior';
import { labelTexture } from './textures';
import { loadPano, panoNow } from './panos';
import { projection } from './Projection';
import { exits } from './route';
import { Measures, SignTracker, signAt } from './Signs';
import { FOV, look, model, rig, runQueued, setModelReady, useTour } from './tourState';

const SUN_DIR = new Vector3(0.62, 0.5, -0.6).normalize();
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

function Lighting() {
  const center = useTour((s) => s.plan.center);
  const { gl, scene } = useThree();
  const sun = useRef<DirectionalLight>(null);
  useEffect(() => {
    const pm = new PMREMGenerator(gl);
    const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.42;
    return () => {
      scene.environment = null;
      env.dispose();
      pm.dispose();
    };
  }, [gl, scene]);
  useEffect(() => {
    if (!sun.current) return;
    sun.current.target.position.set(center.x, 0, center.z);
    sun.current.target.updateMatrixWorld();
  }, [center]);
  const p = SUN_DIR.clone().multiplyScalar(70).add(new Vector3(center.x, 0, center.z));
  return (
    <>
      <SkyDome time="day" sun={[SUN_DIR.x, SUN_DIR.y, SUN_DIR.z]} />
      <hemisphereLight args={['#eef3f7', '#b9a98c', 0.35]} />
      <directionalLight
        ref={sun}
        position={p}
        intensity={3.2}
        color="#fff1dc"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-30}
        shadow-camera-right={30}
        shadow-camera-top={30}
        shadow-camera-bottom={-30}
        shadow-camera-near={1}
        shadow-camera-far={160}
        shadow-radius={2.5}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
      />
    </>
  );
}

const MIN_FOV = 32;
const MAX_FOV = 78;
/** Shortest turn from one direction to another. */
const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const zoomTo = (fov: number) => (look.fov = Math.max(MIN_FOV, Math.min(MAX_FOV, fov)));

/** First-person camera: walks between spots, drag to look, wheel or pinch to zoom, click a way out to take it. */
function WalkRig() {
  const { camera, gl } = useThree();
  useEffect(() => {
    const el = gl.domElement;
    const pts = new Map<number, { x: number; y: number }>(); // fingers (or the mouse) currently down
    let pinch = 0; // finger spread at the last pinch step
    let travel = 0; // how far the press has moved: a still press is a click
    const spread = () => {
      const [a, b] = [...pts.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const onDown = (e: PointerEvent) => {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      travel = pts.size === 1 ? 0 : 99;
      if (pts.size === 2) pinch = spread();
      el.style.cursor = 'grabbing';
    };
    const onMove = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      travel += Math.hypot(dx, dy);
      if (travel > 6) rig.face = null; // the visitor is looking around: stop steering
      if (pts.size >= 2) {
        // two fingers: spreading them zooms in, as on a photo
        const d = spread();
        if (pinch > 0 && d > 0) zoomTo(look.fov * (pinch / d));
        pinch = d;
        return;
      }
      // mouse: brisk turn; touch: the room follows the finger
      const cam = camera as PerspectiveCamera;
      const k =
        e.pointerType === 'touch'
          ? (1.6 * cam.fov * Math.PI) / 180 / Math.max(1, el.clientHeight)
          : (look.fov / FOV) * 0.0036;
      look.tYaw -= dx * k;
      look.tPitch = Math.max(-1.2, Math.min(1.1, look.tPitch + dy * k));
    };
    const onUp = (e: PointerEvent) => {
      const ours = pts.delete(e.pointerId);
      if (ours && e.type === 'pointerup' && travel <= 6 && pts.size === 0) {
        const box = el.getBoundingClientRect();
        const to = signAt(e.clientX - box.left, e.clientY - box.top);
        if (to) useTour.getState().go(to);
      }
      pinch = pts.size === 2 ? spread() : 0;
      if (pts.size === 0) el.style.cursor = '';
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomTo(look.fov + e.deltaY * 0.03);
    };
    const onKey = (e: KeyboardEvent) => {
      const on = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || on?.closest?.('input, textarea, select, .modal-backdrop')) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const { go, back, plan, nodeId } = useTour.getState();
      if (k === 'ArrowLeft' || k === 'a' || k === 'ArrowRight' || k === 'd') {
        rig.face = null;
        look.tYaw += k === 'ArrowLeft' || k === 'a' ? -0.3 : 0.3;
      } else if (k === 'ArrowDown' || k === 's') back();
      else if (k === 'ArrowUp' || k === 'w') {
        // the way out nearest to where you are facing
        const off = (x: { x: number; z: number }) => Math.abs(turn(look.tYaw, Math.atan2(x.x - rig.x, -(x.z - rig.z))));
        const best = exits(plan, nodeId).slice().sort((p, q) => off(p) - off(q))[0];
        if (best && off(best) < 1.1) go(best.to.id);
      } else return;
      e.preventDefault();
    };
    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    el.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
    };
  }, [gl, camera]);

  const wide = useRef(0);
  useFrame(({ size }, dt) => {
    const cam = camera as PerspectiveCamera;
    dt = Math.min(dt, 0.1);
    if (rig.t < 1) {
      rig.t = Math.min(1, rig.t + (dt / rig.dur) * (rig.queued ? 2.5 : 1));
      const { way, cum } = rig;
      const len = cum[cum.length - 1];
      const at = (d: number) => {
        let i = 0;
        while (i < cum.length - 2 && d > cum[i + 1]) i++;
        const f = Math.max(0, Math.min(1, (d - cum[i]) / (cum[i + 1] - cum[i])));
        return { i, f, x: way[i].x + (way[i + 1].x - way[i].x) * f, z: way[i].z + (way[i + 1].z - way[i].z) * f };
      };
      const d = ease(rig.t) * len;
      const here = at(d);
      rig.x = here.x;
      rig.z = here.z;
      rig.hop = here.i;
      rig.hopT = here.f;
      if (rig.face) {
        // look where you are going, then turn to the room over the last few steps
        const ahead = at(Math.min(len, d + 3));
        const arriving = len - d < Math.min(4.5, len * 0.45);
        const dir = arriving ? rig.face.yaw : Math.atan2(ahead.x - here.x, -(ahead.z - here.z));
        look.tYaw += turn(look.tYaw, dir) * (1 - Math.exp(-dt * 3.2));
        look.tPitch += (rig.face.pitch - look.tPitch) * (1 - Math.exp(-dt * 3.2));
      }
      if (rig.t >= 1) runQueued();
    } else if (rig.face) {
      const left = turn(look.tYaw, rig.face.yaw);
      look.tYaw += left * (1 - Math.exp(-dt * 3.6));
      look.tPitch += (rig.face.pitch - look.tPitch) * (1 - Math.exp(-dt * 3.6));
      if (Math.abs(left) < 0.004) rig.face = null;
    }
    const s = 1 - Math.exp(-dt * 14);
    look.yaw += (look.tYaw - look.yaw) * s;
    look.pitch += (look.tPitch - look.pitch) * s;
    cam.position.set(rig.x, EYE, rig.z);
    cam.rotation.set(look.pitch, -look.yaw, 0, 'YXZ');
    // the zoom is a landscape lens; portrait screens widen it so the room still fits across
    const extra = rig.t > 0.6 ? (rig.way[rig.way.length - 1].wide ?? 0) : 0;
    wide.current += (extra - wide.current) * (1 - Math.exp(-dt * 3));
    const fov = fitFov(look.fov + wide.current, size.width / size.height, 92);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov += (fov - cam.fov) * s;
      cam.updateProjectionMatrix();
    }
  });
  return null;
}

/** Bird's-eye "dollhouse" with the ceiling lifted off. */
function DollhouseRig() {
  const { camera, size } = useThree();
  const { center, type } = useTour((s) => s.plan);
  const k = type === '1RK' ? 0.64 : 1; // the small flat is seen from closer by
  useEffect(() => {
    const cam = camera as PerspectiveCamera;
    cam.position.set(center.x + 26 * k, 46 * k, center.z + 40 * k);
    cam.lookAt(center.x, 0, center.z);
  }, [camera, center, k]);
  useEffect(() => {
    const cam = camera as PerspectiveCamera;
    cam.fov = fitFov(45, size.width / size.height, 62);
    cam.updateProjectionMatrix();
  }, [camera, size.width, size.height]);
  return (
    <OrbitControls
      target={[center.x, 0, center.z]}
      enableDamping
      maxPolarAngle={1.25}
      minDistance={18 * k}
      maxDistance={110}
    />
  );
}

const noRay = () => null;
/** Ring on the floor at a spot you can see; its sign and the click are handled on screen (Signs.tsx). */
function FloorRing({ n }: { n: TourNode }) {
  const g = useRef<Group>(null);
  useFrame(({ clock }) => {
    if (!g.current) return;
    g.current.visible = rig.t >= 1;
    g.current.scale.setScalar(1 + Math.sin(clock.elapsedTime * 2.4) * 0.04);
  });
  return (
    <group ref={g} position={[n.x, 0.03, n.z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={11} raycast={noRay}>
        <circleGeometry args={[0.95, 40]} />
        <meshBasicMaterial color="#1e2430" transparent opacity={0.28} depthWrite={false} depthTest={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={12} raycast={noRay}>
        <ringGeometry args={[0.62, 0.86, 40]} />
        <meshBasicMaterial color="#ffffff" transparent depthWrite={false} depthTest={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Labelled circle in the dollhouse: step inside there. */
function DollSpot({ n }: { n: TourNode }) {
  const [hover, setHover] = useState(false);
  const go = useTour((s) => s.go);
  const tex = useMemo(() => labelTexture(n.label), [n.label]);
  useEffect(() => () => tex.dispose(), [tex]);
  useEffect(() => () => void (document.body.style.cursor = ''), []);
  return (
    <group
      position={[n.x, 0.03, n.z]}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        if (e.delta <= 6) go(n.id);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHover(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHover(false);
        document.body.style.cursor = '';
      }}
    >
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.42, 40]} />
        <meshBasicMaterial color="#1e2430" transparent opacity={hover ? 0.45 : 0.28} depthWrite={false} side={DoubleSide} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} renderOrder={2}>
        <ringGeometry args={[0.93, 1.29, 40]} />
        <meshBasicMaterial color={hover ? '#f4e6cc' : '#ffffff'} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <sprite renderOrder={3} position={[0, 3.4, 0]} scale={[6.4, 1.6, 1]}>
        <spriteMaterial map={tex} transparent depthWrite={false} depthTest={false} />
      </sprite>
    </group>
  );
}

/** Photoreal render of a spot: an equirectangular image on a sphere around the eye, faded in over the live 3D view. */
function PanoSphere({ url, onCovered }: { url: string; onCovered: () => void }) {
  const [tex, setTex] = useState<Texture | null>(() => panoNow(url)); // usually here already: then there is nothing to fade
  const [instant] = useState(!!tex);
  useEffect(() => {
    let live = true;
    loadPano(url).then(
      (t) => live && setTex(t),
      () => {},
    );
    return () => void (live = false);
  }, [url]);
  const ref = useRef<Mesh>(null);
  const mat = useRef<MeshBasicMaterial>(null);
  const done = useRef(false);
  useFrame((_, dt) => {
    ref.current?.position.set(rig.x, EYE, rig.z);
    if (!mat.current || done.current) return;
    mat.current.opacity = instant ? 1 : Math.min(1, mat.current.opacity + dt / 0.35);
    if (mat.current.opacity < 1) return;
    done.current = true;
    onCovered();
  });
  if (!tex) return null;
  return (
    <mesh ref={ref} scale={[-1, 1, 1]} renderOrder={10}>
      <sphereGeometry args={[60, 96, 48]} />
      <meshBasicMaterial ref={mat} map={tex} side={BackSide} depthTest={false} depthWrite={false} toneMapped={false} transparent opacity={instant ? 1 : 0} />
    </mesh>
  );
}

/** Warm the cache with the panoramas of the rooms that lead off this one. */
function PanoPreload({ current }: { current: TourNode }) {
  const plan = useTour((s) => s.plan);
  useEffect(() => {
    const t = setTimeout(() => {
      for (const [a, b] of plan.links) {
        const url = plan.nodeById[a === current.id ? b : b === current.id ? a : '']?.pano;
        if (url) loadPano(url).catch(() => {});
      }
    }, 400);
    return () => clearTimeout(t);
  }, [current, plan]);
  return null;
}

/** While walking, paints the live model with the photos taken at either end of the stretch (see Projection.ts). */
function PhotoWalk({ covered }: { covered: boolean }) {
  const { scene, gl } = useThree();
  const shown = useRef({ hop: -1, way: rig.way, mix: 0 });
  useEffect(
    () => () => {
      scene.overrideMaterial = null;
      gl.shadowMap.autoUpdate = true;
    },
    [scene, gl],
  );
  useFrame((_, dt) => {
    const { way, hop, hopT, t } = rig;
    const st = shown.current;
    const from = way[hop];
    const to = way[Math.min(hop + 1, way.length - 1)];
    for (const n of way.slice(hop, hop + 3)) if (t < 1 && n.pano && !panoNow(n.pano)) loadPano(n.pano).catch(() => {});
    const a = panoNow(from.pano);
    const b = panoNow(to.pano);
    // with no photo at hand: the live flat, or the last photos until that is ready
    const keep = !model.ready && st.hop >= 0;
    const on = (t < 1 || !covered) && ((!!(a || b) && (t < 1 || !!b)) || keep);
    if (on && (a || b)) {
      if (st.hop !== hop || st.way !== way) Object.assign(st, { hop, way, mix: a ? 0 : 1 });
      // a photo that arrives late is eased in rather than popping up
      const want = !b ? 0 : !a || t >= 1 ? 1 : hopT * hopT * (3 - 2 * hopT);
      st.mix += Math.max(-dt * 4, Math.min(t >= 1 ? 1 : dt * 4, want - st.mix));
      const u = projection.uniforms;
      u.mapA.value = a ?? b;
      u.mapB.value = b ?? a;
      u.eyeA.value.set((a ? from : to).x, EYE, (a ? from : to).z);
      u.eyeB.value.set((b ? to : from).x, EYE, (b ? to : from).z);
      u.mixAB.value = st.mix;
    }
    scene.overrideMaterial = on ? projection : null;
    gl.shadowMap.autoUpdate = !on; // nothing is lit meanwhile
  });
  return null;
}

/**
 * Builds the live flat's drawing programs in the background: once the first photo is up, or as soon as the flat itself is
 * needed. Built while drawing, they froze the page for about ten seconds.
 */
function PrepareModel({ flat, when }: { flat: RefObject<Group | null>; when: boolean }) {
  const { gl, scene, camera } = useThree();
  const plan = useTour((s) => s.plan);
  const begun = useRef(false);
  const late = useRef(0);
  useEffect(() => {
    begun.current = false; // another flat has other lights, so other programs
    setModelReady(false);
    return () => {
      begun.current = true;
      window.clearTimeout(late.current);
      setModelReady(false);
    };
  }, [plan, gl]);
  useFrame(() => {
    if (begun.current || !flat.current || !(when || model.wanted)) return;
    begun.current = true;
    const finish = () => {
      if (useTour.getState().plan !== plan || !flat.current) return;
      window.clearTimeout(late.current);
      setModelReady(true);
    };
    const shown = flat.current.visible;
    flat.current.visible = true; // its lamps count: programs are built for the lights in view
    const ready = gl.compileAsync(scene, camera);
    flat.current.visible = shown;
    ready.then(finish, finish);
    late.current = window.setTimeout(finish, 20000); // draw anyway if the browser never reports back
  });
  return null;
}

export function TourScene({ drop }: { drop: number }) {
  const { nodeId, mode, plan, sizes } = useTour();
  const current = plan.nodeById[nodeId];
  const [moving, setMoving] = useState(false);
  const flat = useRef<Group>(null);
  useFrame(({ scene }) => {
    const m = rig.t < 1;
    if (m !== moving) setMoving(m);
    // skipped behind a photo that fills the view, and until it can be drawn without a freeze (painted with photos it always can)
    if (flat.current) flat.current.visible = !covered && (!!scene.overrideMaterial || model.ready);
  });
  const panoOn = mode === 'walk' && !moving && !!current.pano;
  // once a photo fully covers the view, the live model behind it is skipped (a big saving on phones)
  const [coveredBy, setCoveredBy] = useState<string | null>(null);
  const covered = panoOn && coveredBy === current.pano;
  // before the next frame is drawn: a later reset could undo the photo's own "covered" and leave the walking effect on
  useLayoutEffect(() => setCoveredBy(null), [panoOn, current.id]);
  return (
    <>
      <Lighting />
      <fog attach="fog" args={[HAZE.day, 850, 5600]} />
      <group ref={flat} visible={false}>
        <Interior plan={plan} showCeiling={mode === 'walk'} drop={drop} />
      </group>
      <PrepareModel flat={flat} when={covered} />
      {mode === 'dollhouse' && plan.nodes.map((n) => !n.via && <DollSpot key={n.id} n={n} />)}
      {mode === 'walk' && !moving && exits(plan, nodeId).map((x) => x.ring && <FloorRing key={x.to.id} n={x.to} />)}
      {mode === 'walk' && !moving && sizes && <Measures />}
      {mode === 'walk' ? <WalkRig /> : <DollhouseRig />}
      {mode === 'walk' && <PhotoWalk covered={covered} />}
      {mode === 'walk' && <SignTracker />}
      {panoOn && <PanoSphere key={current.pano} url={current.pano!} onCovered={() => setCoveredBy(current.pano!)} />}
      {mode === 'walk' && <PanoPreload current={current} />}
    </>
  );
}
