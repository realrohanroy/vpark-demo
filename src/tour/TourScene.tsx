import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls, Sky } from '@react-three/drei';
import {
  BackSide,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  PerspectiveCamera,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector3,
  type DirectionalLight,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EYE, NODES, PLAN_CENTER, type TourNode } from '../data/interior2bhk';
import { Interior } from './Interior';
import { labelTexture } from './textures';
import { SEES } from './sightlines';
import { NODE_BY_ID, look, rig, useTour } from './tourState';

const SUN_DIR = new Vector3(0.62, 0.5, -0.6).normalize();
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

function Lighting() {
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
    sun.current.target.position.set(PLAN_CENTER.x, 0, PLAN_CENTER.z);
    sun.current.target.updateMatrixWorld();
  }, []);
  const p = SUN_DIR.clone().multiplyScalar(70).add(new Vector3(PLAN_CENTER.x, 0, PLAN_CENTER.z));
  return (
    <>
      <Sky sunPosition={SUN_DIR.toArray()} distance={4500} turbidity={6} rayleigh={1.2} mieCoefficient={0.004} />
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
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
      />
    </>
  );
}

/** First-person camera: glides between spots, drag to look, wheel to zoom. */
function WalkRig() {
  const { camera, gl } = useThree();
  useEffect(() => {
    const el = gl.domElement;
    let down: { x: number; y: number; id: number } | null = null;
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY, id: e.pointerId };
      el.style.cursor = 'grabbing';
    };
    const onMove = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      const k = (look.fov / 72) * 0.0042;
      look.tYaw -= (e.clientX - down.x) * k;
      look.tPitch = Math.max(-1.2, Math.min(1.1, look.tPitch + (e.clientY - down.y) * k));
      down.x = e.clientX;
      down.y = e.clientY;
    };
    const onUp = () => {
      down = null;
      el.style.cursor = '';
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      look.fov = Math.max(40, Math.min(85, look.fov + e.deltaY * 0.03));
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') look.tYaw -= 0.25;
      if (e.key === 'ArrowRight') look.tYaw += 0.25;
      if (e.key === 'ArrowUp') look.tPitch = Math.min(1.1, look.tPitch + 0.15);
      if (e.key === 'ArrowDown') look.tPitch = Math.max(-1.2, look.tPitch - 0.15);
    };
    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    el.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
    };
  }, [gl]);

  useFrame((_, dt) => {
    const cam = camera as PerspectiveCamera;
    if (rig.t < 1) {
      rig.t = Math.min(1, rig.t + dt / rig.dur);
      const e = ease(rig.t);
      rig.x = rig.fromX + (rig.toX - rig.fromX) * e;
      rig.z = rig.fromZ + (rig.toZ - rig.fromZ) * e;
    }
    const s = 1 - Math.exp(-dt * 14);
    look.yaw += (look.tYaw - look.yaw) * s;
    look.pitch += (look.tPitch - look.pitch) * s;
    cam.position.set(rig.x, EYE, rig.z);
    cam.rotation.set(look.pitch, -look.yaw, 0, 'YXZ');
    if (Math.abs(cam.fov - look.fov) > 0.01) {
      cam.fov += (look.fov - cam.fov) * s;
      cam.updateProjectionMatrix();
    }
  });
  return null;
}

/** Bird's-eye "dollhouse" with the ceiling lifted off. */
function DollhouseRig() {
  const { camera } = useThree();
  useEffect(() => {
    const cam = camera as PerspectiveCamera;
    cam.position.set(PLAN_CENTER.x + 26, 46, PLAN_CENTER.z + 40);
    cam.fov = 45;
    cam.updateProjectionMatrix();
    cam.lookAt(PLAN_CENTER.x, 0, PLAN_CENTER.z);
  }, [camera]);
  return (
    <OrbitControls
      target={[PLAN_CENTER.x, 0, PLAN_CENTER.z]}
      enableDamping
      maxPolarAngle={1.25}
      minDistance={18}
      maxDistance={110}
    />
  );
}

function Hotspot({ n, current, mode, overlay }: { n: TourNode; current: TourNode; mode: 'walk' | 'dollhouse'; overlay: boolean }) {
  const [hover, setHover] = useState(false);
  const go = useTour((s) => s.go);
  const tex = useMemo(() => labelTexture(n.label), [n.label]);
  const ring = useRef<Group>(null);
  useEffect(() => () => tex.dispose(), [tex]);
  useEffect(() => () => void (document.body.style.cursor = ''), []);
  useFrame(({ clock }) => {
    if (ring.current) ring.current.scale.setScalar((hover ? 1.18 : 1) + Math.sin(clock.elapsedTime * 2.4) * 0.03);
  });

  const far = Math.hypot(n.x - current.x, n.z - current.z);
  if (mode === 'walk' && (n.id === current.id || far > 24)) return null;
  // on top of a photo the walls no longer hide circles, so show only spots in plain sight
  if (overlay && !SEES[current.id][n.id]) return null;
  const big = mode === 'dollhouse' ? 1.5 : 1;

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta > 6) return;
    go(n.id, mode === 'walk' ? 'walk' : 'jump');
  };
  return (
    <group
      position={[n.x, 0.03, n.z]}
      onClick={onClick}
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
      <group ref={ring}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={overlay ? 11 : 0}>
          <circleGeometry args={[0.95 * big, 40]} />
          <meshBasicMaterial color="#1e2430" transparent opacity={hover ? 0.45 : 0.28} depthWrite={false} depthTest={!overlay} side={DoubleSide} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0]} renderOrder={overlay ? 12 : 2}>
          <ringGeometry args={[0.62 * big, 0.86 * big, 40]} />
          <meshBasicMaterial color={hover ? '#f4e6cc' : '#ffffff'} transparent depthWrite={false} depthTest={!overlay} toneMapped={false} />
        </mesh>
      </group>
      {(hover || mode === 'dollhouse' || far < 14) && (
        <sprite renderOrder={overlay ? 13 : 3} position={[0, mode === 'dollhouse' ? 3.4 : 1.05, 0]} scale={mode === 'dollhouse' ? [6.4, 1.6, 1] : [2.6, 0.65, 1]}>
          <spriteMaterial map={tex} transparent depthWrite={false} depthTest={mode === 'walk' && !overlay} />
        </sprite>
      )}
    </group>
  );
}

/* Rendered panoramas stay cached (a 4K panorama is ~32 MB on the GPU, so only the most recent few). */
const PANO_KEEP = 5;
const panoCache = new Map<string, Promise<Texture>>();
function loadPano(url: string) {
  let p = panoCache.get(url);
  if (p) {
    panoCache.delete(url); // refresh: most recently used goes last
    panoCache.set(url, p);
  } else {
    p = new TextureLoader().loadAsync(url).then((t) => {
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    });
    p.catch(() => panoCache.delete(url)); // a missing file falls back to the live 3D view; retry next time
    panoCache.set(url, p);
    while (panoCache.size > PANO_KEEP) {
      const [oldUrl, old] = panoCache.entries().next().value!;
      panoCache.delete(oldUrl);
      old.then((t) => t.dispose()).catch(() => {});
    }
  }
  return p;
}
export function disposePanos() {
  for (const p of panoCache.values()) p.then((t) => t.dispose()).catch(() => {});
  panoCache.clear();
}

/** Photoreal render of a spot: an equirectangular image on a sphere around the eye, faded in over the live 3D view. */
function PanoSphere({ url }: { url: string }) {
  const [tex, setTex] = useState<Texture | null>(null);
  useEffect(() => {
    let live = true;
    loadPano(url).then(
      (t) => live && setTex(t),
      () => {},
    );
    return () => {
      live = false;
      setTex(null);
    };
  }, [url]);
  const ref = useRef<Mesh>(null);
  const mat = useRef<MeshBasicMaterial>(null);
  useFrame((_, dt) => {
    ref.current?.position.set(rig.x, EYE, rig.z);
    if (mat.current && mat.current.opacity < 1) mat.current.opacity = Math.min(1, mat.current.opacity + dt / 0.35);
  });
  if (!tex) return null;
  return (
    <mesh ref={ref} scale={[-1, 1, 1]} renderOrder={10}>
      <sphereGeometry args={[60, 96, 48]} />
      <meshBasicMaterial ref={mat} map={tex} side={BackSide} depthTest={false} depthWrite={false} toneMapped={false} transparent opacity={0} />
    </mesh>
  );
}

/** Warm the cache with the panoramas of the spots you can walk to from here. */
function PanoPreload({ current }: { current: TourNode }) {
  useEffect(() => {
    const t = setTimeout(() => {
      for (const n of NODES) if (n.pano && n.id !== current.id && SEES[current.id][n.id]) loadPano(n.pano).catch(() => {});
    }, 600);
    return () => clearTimeout(t);
  }, [current]);
  return null;
}

export function TourScene({ drop }: { drop: number }) {
  const { nodeId, mode } = useTour();
  const current = NODE_BY_ID[nodeId];
  const [moving, setMoving] = useState(false);
  useFrame(() => {
    const m = rig.t < 1;
    if (m !== moving) setMoving(m);
  });
  const panoOn = mode === 'walk' && !moving && !!current.pano;
  return (
    <>
      <Lighting />
      <fog attach="fog" args={['#dfe6ea', 400, 3200]} />
      <Interior showCeiling={mode === 'walk'} drop={drop} />
      {NODES.map((n) => (
        <Hotspot key={n.id} n={n} current={current} mode={mode} overlay={panoOn} />
      ))}
      {mode === 'walk' ? <WalkRig /> : <DollhouseRig />}
      {panoOn && <PanoSphere url={current.pano!} />}
      {mode === 'walk' && <PanoPreload current={current} />}
    </>
  );
}
