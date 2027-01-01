import { DoubleSide, ShaderMaterial, Vector3, type Texture } from 'three';

/**
 * Walking between two photos. The live model is drawn, but every surface is coloured with what the rendered
 * panoramas at the last and the next spot saw there, blending from one to the other. The room keeps its photoreal
 * look while you move and, at either end, matches the panorama exactly, so arriving is seamless.
 */
export const projection = new ShaderMaterial({
  uniforms: {
    mapA: { value: null as Texture | null },
    mapB: { value: null as Texture | null },
    eyeA: { value: new Vector3() },
    eyeB: { value: new Vector3() },
    mixAB: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec3 vWorld;
    void main() {
      vec4 p = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        p = instanceMatrix * p;
      #endif
      vec4 w = modelMatrix * p;
      vWorld = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D mapA;
    uniform sampler2D mapB;
    uniform vec3 eyeA;
    uniform vec3 eyeB;
    uniform float mixAB;
    varying vec3 vWorld;
    vec3 seen(sampler2D map, vec3 eye) {
      vec3 d = normalize(vWorld - eye);
      vec2 uv = vec2(fract(atan(d.z, d.x) / 6.28318530718), 0.5 + asin(clamp(d.y, -1.0, 1.0)) / 3.14159265359);
      return textureLod(map, uv, 0.0).rgb; // no mip level: it would show a line where the panorama wraps
    }
    void main() {
      gl_FragColor = vec4(mix(seen(mapA, eyeA), seen(mapB, eyeB), mixAB), 1.0);
      #include <colorspace_fragment>
    }`,
  side: DoubleSide,
  toneMapped: false,
});
