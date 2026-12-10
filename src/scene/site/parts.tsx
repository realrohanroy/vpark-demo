/** Small React building blocks for the site: flat polygons and instanced meshes from a list. */
import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, type BufferGeometry, Euler, InstancedMesh, type Material, Matrix4, Quaternion, Vector3 } from 'three';
import type { Vec2 } from '../../data/site';
import { flatGeometry } from '../prism';

export const noRaycast = () => null;

export function Flat({ poly, y, color, roughness = 1 }: { poly: readonly Vec2[]; y: number; color: string; roughness?: number }) {
  const geo = useMemo(() => flatGeometry(poly, y), [poly, y]);
  return (
    <mesh geometry={geo} receiveShadow raycast={noRaycast}>
      <meshStandardMaterial color={color} roughness={roughness} />
    </mesh>
  );
}

export interface Inst {
  /** Position (x, y, z). */
  p: readonly [number, number, number];
  /** Rotation about Y (radians); optional tilt about the local X and Z axes. */
  r?: number;
  tilt?: readonly [number, number];
  /** Scale; a single number scales evenly. */
  s?: number | readonly [number, number, number];
  c?: string | Color;
}

/** One instanced mesh for a fixed list of placements. */
export function Instances({
  geometry,
  material,
  items,
  cast = true,
  receive = true,
}: {
  geometry: BufferGeometry;
  material: Material;
  items: readonly Inst[];
  cast?: boolean;
  receive?: boolean;
}) {
  const ref = useRef<InstancedMesh>(null!);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const m = new Matrix4();
    const q = new Quaternion();
    const e = new Euler();
    const col = new Color();
    items.forEach((it, i) => {
      e.set(it.tilt?.[0] ?? 0, it.r ?? 0, it.tilt?.[1] ?? 0, 'YXZ');
      q.setFromEuler(e);
      const s = it.s ?? 1;
      const sv = typeof s === 'number' ? new Vector3(s, s, s) : new Vector3(s[0], s[1], s[2]);
      m.compose(new Vector3(it.p[0], it.p[1], it.p[2]), q, sv);
      ref.current.setMatrixAt(i, m);
      if (it.c !== undefined) ref.current.setColorAt(i, col.set(it.c));
    });
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [items]);
  if (items.length === 0) return null;
  return <instancedMesh ref={ref} args={[geometry, material, items.length]} castShadow={cast} receiveShadow={receive} raycast={noRaycast} />;
}
