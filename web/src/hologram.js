// The hologram surface: dark glass with bright rims, studio reflections, etched panel lines and scan lines.
import { AdditiveBlending, Color, CustomBlending, DoubleSide, LineBasicMaterial, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector3 } from 'three'

export const time = { value: 0 } // shared by every hologram; seconds

const vertexShader = /* glsl */ `
  uniform vec3 size;
  varying vec3 vWorld, vNormalW, vLocal;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormalW = (vec4(normalMatrix * normal, 0.0) * viewMatrix).xyz;
    vLocal = position * size; // millimetres, so etched lines keep their spacing at any size
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`

const fragmentShader = /* glsl */ `
  uniform vec3 tint;
  uniform float glow, hole, time;
  varying vec3 vWorld, vNormalW, vLocal;

  // A dark studio with long softbox lights: what polished metal needs to look like metal.
  float studio(vec3 r) {
    float sky = 0.16 * smoothstep(-0.2, 1.0, r.y);
    float around = atan(r.z, r.x);
    float high = smoothstep(0.16, 0.05, abs(r.y - 0.5)) * smoothstep(-0.2, 0.5, cos(around - 0.8));
    float low = smoothstep(0.05, 0.01, abs(r.y - 0.08)) * 0.5;
    float side = smoothstep(0.985, 1.0, cos(around + 2.2)) * smoothstep(-0.5, 0.2, r.y) * 0.8;
    return sky + high + low + side;
  }

  // Thin lines every 'gap' units, fading out before they become too fine to draw.
  float lines(float at, float gap) {
    float x = at / gap, w = fwidth(x);
    return (1.0 - smoothstep(0.0, 1.5 * w, abs(fract(x - 0.5) - 0.5))) * smoothstep(0.35, 0.1, w);
  }

  void main() {
    vec3 n = normalize(vNormalW) * (gl_FrontFacing ? 1.0 : -1.0);
    vec3 v = normalize(cameraPosition - vWorld);
    float rim = pow(1.0 - abs(dot(n, v)), 2.6);
    float light = 0.5 + 0.5 * dot(n, normalize(vec3(0.4, 0.8, 0.45)));

    // Etch only across the surface, never along it.
    vec3 across = 1.0 - abs(n);
    float etched = max(lines(vLocal.y, 8.0) * step(0.3, across.y), lines(vLocal.y, 2.0) * 0.25 * step(0.3, across.y));

    float y = vWorld.y;
    float scan = mix(1.0, 0.72 + 0.28 * sin(y * 3.6 - time * 4.0), smoothstep(1.6, 0.5, fwidth(y * 3.6)));
    float sweep = exp(-pow((fract(y / 320.0 - time * 0.09) - 0.5) * 34.0, 2.0));

    vec3 pale = mix(tint, vec3(0.85, 0.96, 1.0), 0.55);
    vec3 colour = tint * (0.02 + 0.17 * light * light)
      + tint * rim * 0.8
      + pale * studio(reflect(-v, n)) * 0.3
      + tint * etched * 0.12;
    colour = colour * scan * (1.0 + glow) + tint * (sweep * 0.3 + glow * 0.05);

    colour /= 1.0 + 0.55 * max(colour.g, max(colour.r, colour.b)); // keep highlights from washing out detail

    float cover = 0.68 + 0.2 * rim; // how much this surface hides what is behind it
    if (!gl_FrontFacing) { colour *= 0.22; cover *= 0.35; }
    if (hole > 0.5) {
      float hatch = step(0.6, fract((vWorld.x + vWorld.y + vWorld.z) / 6.0));
      colour = tint * (0.08 + 0.2 * hatch + 0.7 * rim);
      cover = 0.08;
    }
    gl_FragColor = vec4(colour, cover);
  }
`

export function surfaceMaterial() {
  return new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { tint: { value: new Color() }, size: { value: new Vector3() }, glow: { value: 0 }, hole: { value: 0 }, time },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    // Light adds up, and the surface dims what it covers: glass, not paint.
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  })
}

export const edgeMaterial = () => new LineBasicMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false })

/** Faint cone of light rising from the floor projector. */
export const beamMaterial = () =>
  new ShaderMaterial({
    vertexShader: `varying float h; void main() { h = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying float h; void main() { gl_FragColor = vec4(vec3(0.05, 0.3, 0.7) * pow(1.0 - h, 3.0) * 0.06, 1.0); }`,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
  })
