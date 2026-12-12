/**
 * The 24 m road in front of the site (from the stilt plan): footpaths with kerbs, two carriageways with lane
 * markings, a raised median with a hedge, street lights and a few cars. Palms on the median are planted by
 * Vegetation.
 */
import { useMemo } from 'react';
import { MeshStandardMaterial } from 'three';
import { glowsAtDusk, unitBox } from '../materials';
import { carGeometries, ROAD, seeded, streetLightGeometries } from './geo';
import { Instances, noRaycast, type Inst } from './parts';

const LENGTH = 1400; // the road runs off into the haze both ways
const STEP = 32; // street light spacing

const mat = {
  asphalt: new MeshStandardMaterial({ color: '#4e5054', roughness: 0.95 }),
  paving: new MeshStandardMaterial({ color: '#b9b2a6', roughness: 0.95 }),
  kerb: new MeshStandardMaterial({ color: '#d9d6cf', roughness: 0.8 }),
  hedge: new MeshStandardMaterial({ color: '#4f7a3a', roughness: 1 }),
  paint: new MeshStandardMaterial({ color: '#eceae4', roughness: 0.7 }),
  pole: new MeshStandardMaterial({ color: '#5d6166', roughness: 0.5, metalness: 0.5 }),
  lamp: glowsAtDusk(new MeshStandardMaterial({ color: '#f4f1e8', emissive: '#ffd59a' }), 4),
  car: new MeshStandardMaterial({ roughness: 0.3, metalness: 0.55 }),
  carDark: new MeshStandardMaterial({ color: '#1d2126', roughness: 0.25, metalness: 0.3 }),
  head: glowsAtDusk(new MeshStandardMaterial({ color: '#f0f0f0', emissive: '#fff4dc' }), 5),
  tail: glowsAtDusk(new MeshStandardMaterial({ color: '#7a1515', emissive: '#ff2a1a' }), 3),
};

export function Road() {
  const { edge, footpath, carriageway, median, centre, far } = ROAD;
  const near = edge + footpath + carriageway / 2; // centre of the carriageway on the site side
  const farC = far - footpath - carriageway / 2;

  const dashes = useMemo<Inst[]>(() => {
    const list: Inst[] = [];
    for (let x = -LENGTH / 2; x < LENGTH / 2; x += 10) for (const z of [near, farC]) list.push({ p: [x, 0.07, z], s: [3, 0.02, 0.15] });
    return list;
  }, [near, farC]);

  const lights = useMemo<Inst[]>(() => {
    const list: Inst[] = [];
    for (let x = -LENGTH / 2 + 8; x < LENGTH / 2; x += STEP) list.push({ p: [x, 0.25, centre] });
    return list;
  }, [centre]);

  const cars = useMemo(() => {
    const r = seeded(11);
    const colours = ['#e8e8e8', '#c9ccd0', '#2c2f35', '#8c1c1c', '#b0b4ba', '#20324f', '#efefef'];
    const lanes = [edge + footpath + 2.1, edge + footpath + 6.3, far - footpath - 2.1, far - footpath - 6.3];
    const list: Inst[] = [];
    for (let i = 0; i < 18; i++) {
      const lane = Math.floor(r() * 4);
      const x = -260 + r() * 520;
      if (Math.abs(x) < 8 && lane < 2) continue; // keep the gate mouth clear
      list.push({ p: [x, 0.05, lanes[lane]], r: lane < 2 ? 0 : Math.PI, c: colours[Math.floor(r() * colours.length)] });
    }
    return list;
  }, [edge, far, footpath]);

  const geo = useMemo(() => ({ car: carGeometries(), light: streetLightGeometries() }), []);

  return (
    <group>
      {/* carriageways */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, centre]} material={mat.asphalt} receiveShadow raycast={noRaycast}>
        <planeGeometry args={[LENGTH, far - edge - 2 * footpath]} />
      </mesh>
      {/* footpaths, raised on kerbs */}
      {[edge + footpath / 2, far - footpath / 2].map((z) => (
        <mesh key={z} geometry={unitBox} material={mat.paving} position={[0, 0.08, z]} scale={[LENGTH, 0.16, footpath]} receiveShadow raycast={noRaycast} />
      ))}
      {[edge + footpath, far - footpath].map((z) => (
        <mesh key={z} geometry={unitBox} material={mat.kerb} position={[0, 0.1, z]} scale={[LENGTH, 0.2, 0.22]} receiveShadow raycast={noRaycast} />
      ))}
      {/* median: kerbed strip with a clipped hedge */}
      <mesh geometry={unitBox} material={mat.kerb} position={[0, 0.12, centre]} scale={[LENGTH, 0.24, median]} receiveShadow raycast={noRaycast} />
      <mesh geometry={unitBox} material={mat.hedge} position={[0, 0.6, centre]} scale={[LENGTH, 0.75, median * 0.6]} castShadow receiveShadow raycast={noRaycast} />

      <Instances geometry={unitBox} material={mat.paint} items={dashes} cast={false} />
      <Instances geometry={geo.light.pole} material={mat.pole} items={lights} receive={false} />
      <Instances geometry={geo.light.heads} material={mat.lamp} items={lights} cast={false} receive={false} />

      <Instances geometry={geo.car.body} material={mat.car} items={cars} />
      <Instances geometry={geo.car.dark} material={mat.carDark} items={cars} />
      <Instances geometry={geo.car.head} material={mat.head} items={cars} cast={false} />
      <Instances geometry={geo.car.tail} material={mat.tail} items={cars} cast={false} />
    </group>
  );
}
