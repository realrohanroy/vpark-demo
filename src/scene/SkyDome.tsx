import { useMemo } from 'react';
import { BackSide, Color, ShaderMaterial, Vector3 } from 'three';

const SKIES = {
  day: { zenith: '#4f86bd', mid: '#a5c4dc', horizon: '#dfe3e0', sun: '#fff4dc', glow: 0.35, cloud: '#ffffff', clouds: 0.55 },
  dusk: { zenith: '#39406c', mid: '#a57e98', horizon: '#dd9f86', sun: '#ffb066', glow: 1.1, cloud: '#f6b08c', clouds: 0.5 },
};
/** The haze on the ground fades to exactly the sky's horizon colour, so there is no seam where they meet. */
export const HAZE = { day: SKIES.day.horizon, dusk: SKIES.dusk.horizon };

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

export function SkyDome({ time, sun }: { time: 'day' | 'dusk'; sun: [number, number, number] }) {
  const material = useMemo(() => {
    const s = SKIES[time];
    return new ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      side: BackSide,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        zenith: { value: new Color(s.zenith) },
        mid: { value: new Color(s.mid) },
        horizon: { value: new Color(s.horizon) },
        sunColor: { value: new Color(s.sun) },
        cloudColor: { value: new Color(s.cloud) },
        sunDir: { value: new Vector3(...sun).normalize() },
        glow: { value: s.glow },
        clouds: { value: s.clouds },
      },
    });
  }, [time, sun.join()]);
  return (
    <mesh material={material} frustumCulled={false} renderOrder={-1} raycast={() => null}>
      <sphereGeometry args={[1, 48, 32]} />
    </mesh>
  );
}
