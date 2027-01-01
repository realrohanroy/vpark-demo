import { useMemo } from 'react';
import { BackSide, Color, Matrix3, ShaderMaterial, Vector3 } from 'three';

const SKIES = {
  day: { zenith: '#4f86bd', mid: '#a5c4dc', horizon: '#dfe3e0', sun: '#fff4dc', glow: 0.35, cloud: '#ffffff', clouds: 0.55 },
  // kept below the brightness where the dusk glow (Look.tsx) starts, or the whole sky would bloom
  dusk: { zenith: '#36426f', mid: '#77749a', horizon: '#ab9199', sun: '#ffab70', glow: 0.35, cloud: '#c9a0a0', clouds: 0.5 },
};
/** The haze on the ground fades to exactly the sky's horizon colour, so there is no seam where they meet. */
export const HAZE = { day: SKIES.day.horizon, dusk: SKIES.dusk.horizon };

// the two matrices of three's ACES filmic curve, undone
const ACES_IN = new Matrix3().set(0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777).invert();
const ACES_OUT = new Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602).invert();
/**
 * The aerial view's effects tone-map the finished picture, sky and haze included, which would turn them grey.
 * This gives the scene colour that comes out of the tone mapping as the colour asked for.
 */
export function beforeToneMapping(color: string, exposure: number) {
  const c = new Color(color);
  const v = new Vector3(c.r, c.g, c.b).applyMatrix3(ACES_OUT);
  const undo = (y: number) => {
    y = Math.min(Math.max(y, 0), 0.93); // the curve never quite reaches white
    const a = 1 - 0.983729 * y;
    const b = 0.0245786 - 0.432951 * y;
    const k = -0.000090537 - 0.238081 * y;
    return (-b + Math.sqrt(b * b - 4 * a * k)) / (2 * a);
  };
  v.set(undo(v.x), undo(v.y), undo(v.z)).applyMatrix3(ACES_IN).multiplyScalar(0.6 / exposure);
  return new Color(Math.max(v.x, 0), Math.max(v.y, 0), Math.max(v.z, 0));
}

const vertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  gl_Position = p.xyww; // always behind everything
}`;

const fragment = /* glsl */ `
varying vec3 vDir;
uniform vec3 zenith, mid, horizon, sunColor, cloudColor, sunDir;
uniform float glow, clouds;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; }
  return v;
}
void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  vec3 c = mix(horizon, mid, smoothstep(0.0, 0.2, h));
  c = mix(c, zenith, smoothstep(0.12, 0.85, h));
  float s = max(dot(d, sunDir), 0.0);
  c += sunColor * glow * (0.22 * pow(s, 6.0) + 0.5 * pow(s, 60.0)) * smoothstep(-0.02, 0.1, d.y);
  c += sunColor * 3.0 * smoothstep(0.9996, 0.9999, s);
  // thin high cloud, stretched toward the horizon by perspective
  vec2 uv = d.xz / (d.y + 0.12);
  float n = smoothstep(0.5, 0.86, fbm(uv * vec2(1.1, 2.1) + 3.7));
  c = mix(c, cloudColor, n * clouds * smoothstep(0.03, 0.22, h));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

/** exposure: set it where the picture is tone-mapped after the sky is drawn (the aerial view's effects). */
export function SkyDome({ time, sun, exposure }: { time: 'day' | 'dusk'; sun: [number, number, number]; exposure?: number }) {
  const material = useMemo(() => {
    const s = SKIES[time];
    const color = (c: string) => (exposure ? beforeToneMapping(c, exposure) : new Color(c));
    return new ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      side: BackSide,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        zenith: { value: color(s.zenith) },
        mid: { value: color(s.mid) },
        horizon: { value: color(s.horizon) },
        sunColor: { value: color(s.sun) },
        cloudColor: { value: color(s.cloud) },
        sunDir: { value: new Vector3(...sun).normalize() },
        glow: { value: s.glow },
        clouds: { value: s.clouds },
      },
    });
  }, [time, sun.join(), exposure]);
  return (
    <mesh material={material} frustumCulled={false} renderOrder={-1} raycast={() => null}>
      <sphereGeometry args={[1, 48, 32]} />
    </mesh>
  );
}
