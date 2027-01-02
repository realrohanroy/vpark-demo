/**
 * The look of the 3D scene, matched to the builder's renders:
 *  - SkyEnvironment: a soft gradient sky with a sun glow, rendered once per time of day into the environment
 *    map, so glass and metal reflect a sky (no image files to load).
 *  - PostEffects: soft shading where surfaces meet (GTAO), glow around lit windows and lamps at dusk (bloom),
 *    and a colour grade (warm highlights, cool shadows, a light vignette). Phones get only the grade.
 */
import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { BackSide, Color, HalfFloatType, Matrix4, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, type Camera, type Object3D, type Scene } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { HIGH } from './quality';

export type TimeOfDay = 'day' | 'dusk';

const AO_STRENGTH = 0.85;

/** Sun direction, sky colours and light levels for each time of day. */
export const LOOK = {
  day: {
    sun: [140, 170, 90] as [number, number, number],
    sky: { top: '#6f9ccf', horizon: '#e3e8ea', ground: '#8e8a78' },
    envIntensity: 0.5,
    exposure: 0.92,
    bloom: 0,
    grade: { saturation: 1.06, contrast: 1.07, shadows: [0.97, 0.99, 1.03], highlights: [1.03, 1.0, 0.96], vignette: 0.22 },
  },
  dusk: {
    sun: [-230, 9, 70] as [number, number, number],
    sky: { top: '#3a4d7a', horizon: '#aaa4b4', ground: '#2c2a28' },
    envIntensity: 0.85,
    exposure: 1.3,
    bloom: 0.85,
    grade: { saturation: 1.12, contrast: 1.12, shadows: [0.88, 0.95, 1.12], highlights: [1.1, 1.0, 0.88], vignette: 0.34 },
  },
} as const;

const gradientMaterial = (sky: { top: string; horizon: string; ground: string }) =>
  new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { top: { value: new Color(sky.top) }, horizon: { value: new Color(sky.horizon) }, ground: { value: new Color(sky.ground) } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform vec3 top; uniform vec3 horizon; uniform vec3 ground; varying vec3 vDir;
      void main(){
        float y = vDir.y;
        vec3 c = y > 0.0 ? mix(horizon, top, pow(y, 0.6)) : mix(horizon, ground, pow(-y, 0.4));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });

/** Environment map for reflections: gradient sky plus a glow where the sun is. Re-rendered when the time changes. */
export function SkyEnvironment({ time }: { time: TimeOfDay }) {
  const look = LOOK[time];
  const material = useMemo(() => gradientMaterial(look.sky), [look]);
  const sunDir = new Vector3(...look.sun).normalize().multiplyScalar(80);
  return (
    <Environment key={time} frames={1} resolution={128} environmentIntensity={look.envIntensity}>
      <mesh material={material} scale={100}>
        <sphereGeometry args={[1, 32, 16]} />
      </mesh>
      <Lightformer
        form="circle"
        position={[sunDir.x, sunDir.y, sunDir.z]}
        scale={time === 'day' ? 14 : 22}
        intensity={time === 'day' ? 6 : 3}
        color={time === 'day' ? '#fff1d8' : '#ff9a5c'}
        target={[0, 0, 0]}
      />
    </Environment>
  );
}

/** Colour grade in linear light, before tone mapping. */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    saturation: { value: 1 },
    contrast: { value: 1 },
    shadows: { value: new Vector3(1, 1, 1) },
    highlights: { value: new Vector3(1, 1, 1) },
    vignette: { value: 0 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float saturation; uniform float contrast;
    uniform vec3 shadows; uniform vec3 highlights; uniform float vignette; varying vec2 vUv;
    void main(){
      vec4 t = texture2D(tDiffuse, vUv);
      vec3 c = max(t.rgb, vec3(0.0));
      // contrast around mid-grey in log space
      c = pow(c / 0.18 + 1e-5, vec3(contrast)) * 0.18;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, saturation);
      // split toning: cool shadows, warm highlights
      c *= mix(shadows, highlights, smoothstep(0.02, 0.8, l));
      vec2 d = vUv - 0.5;
      c *= 1.0 - vignette * dot(d, d) * 2.0;
      gl_FragColor = vec4(c, t.a);
    }`,
};

/**
 * Corner shading without the things marked `noCornerShading`: leaves would count as solid cards, and drawing every
 * tree and lamp post of the neighbourhood a second time costs more than it shows.
 */
class CornerShading extends GTAOPass {
  constructor(scene: Scene, camera: Camera) {
    super(scene, camera, 1, 1);
    const pass = this as unknown as { _overrideVisibility(): void; _visibilityCache: Object3D[] };
    const original = pass._overrideVisibility.bind(pass);
    pass._overrideVisibility = () => {
      original();
      scene.traverseVisible((o) => {
        if (o.userData.noCornerShading) pass._visibilityCache.push(o);
      });
      for (const o of pass._visibilityCache) o.visible = false;
    };
  }
}

/** Takes over rendering: scene → corner shading → bloom → grade → tone mapping and sRGB output. */
export function PostEffects({ time }: { time: TimeOfDay }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);

  const fx = useMemo(() => {
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: HIGH ? 2 : 0 });
    const composer = new EffectComposer(gl, target);
    composer.addPass(new RenderPass(scene, camera));
    let ao: GTAOPass | null = null;
    let bloom: UnrealBloomPass | null = null;
    if (HIGH) {
      ao = new CornerShading(scene, camera);
      ao.updateGtaoMaterial({ radius: 2.5, distanceExponent: 1.5, thickness: 2, scale: 1, samples: 8 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 8 });
      ao.blendIntensity = 0;
      composer.addPass(ao);
      bloom = new UnrealBloomPass(new Vector2(1, 1), 0, 0.55, 0.62);
      composer.addPass(bloom);
    }
    const grade = new ShaderPass(GradeShader);
    composer.addPass(grade);
    composer.addPass(new OutputPass());
    return { composer, ao, bloom, grade };
  }, [gl, scene, camera]);

  useEffect(() => () => fx.composer.dispose(), [fx]);

  useEffect(() => {
    fx.composer.setPixelRatio(dpr);
    fx.composer.setSize(size.width, size.height);
    // corner shading is soft anyway: half resolution keeps it cheap
    fx.ao?.setSize(Math.round((size.width * dpr) / 2), Math.round((size.height * dpr) / 2));
  }, [fx, size.width, size.height, dpr]);

  useEffect(() => {
    const look = LOOK[time];
    gl.toneMappingExposure = look.exposure;
    if (fx.bloom) {
      fx.bloom.strength = look.bloom;
      fx.bloom.enabled = look.bloom > 0;
    }
    const u = fx.grade.uniforms;
    u.saturation.value = look.grade.saturation;
    u.contrast.value = look.grade.contrast;
    (u.shadows.value as Vector3).fromArray(look.grade.shadows);
    (u.highlights.value as Vector3).fromArray(look.grade.highlights);
    u.vignette.value = look.grade.vignette;
  }, [fx, time, gl]);

  // Corner shading costs about half the frame, so it fades out while the camera moves and back in once it
  // settles: orbiting and fly-ins stay smooth, still frames get the full look.
  const still = useMemo(() => ({ last: new Matrix4(), since: 0 }), []);
  useFrame(({ invalidate }, delta) => {
    if (fx.ao) {
      const moving = !still.last.equals(camera.matrixWorld);
      still.last.copy(camera.matrixWorld);
      still.since = moving ? 0 : still.since + delta;
      const target = still.since > 0.25 ? AO_STRENGTH : 0;
      fx.ao.blendIntensity += (target - fx.ao.blendIntensity) * Math.min(1, delta * 6);
      if (Math.abs(target - fx.ao.blendIntensity) < 0.01) fx.ao.blendIntensity = target;
      fx.ao.enabled = fx.ao.blendIntensity > 0.02;
      if (fx.ao.blendIntensity < AO_STRENGTH) invalidate(); // keep drawing until the shading is fully back
    }
    fx.composer.render(delta);
  }, 1);
  return null;
}
