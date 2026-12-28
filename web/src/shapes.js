// Solid building blocks. Each fills a 1 x 1 x 1 box centred on the origin, Y up,
// so a part's `size` is simply its real width, height and depth in millimetres.
import Module from 'manifold-3d'

const SEGMENTS = 64
let wasm

export async function loadSolids(options) {
  if (!wasm) {
    wasm = await Module(options)
    wasm.setup()
  }
  return wasm
}

/** The geometry library, once `loadSolids` has finished. */
export const solids = () => wasm

const ellipse = (r, n = SEGMENTS) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * Math.PI
    return [r * Math.cos(a), r * Math.sin(a)]
  })

function gearOutline(teeth = 16) {
  const points = []
  for (let i = 0; i < teeth; i++) {
    for (const [r, at] of [[0.4, 0], [0.4, 0.42], [0.5, 0.56], [0.5, 0.86]]) {
      const a = ((i + at) / teeth) * 2 * Math.PI
      points.push([r * Math.cos(a), r * Math.sin(a)])
    }
  }
  return points
}

/** Spin a closed [radius, height] outline into a solid. */
const spin = ({ CrossSection }, outline) => CrossSection.evenOdd([outline]).revolve(SEGMENTS)
const curve = (n, point) => Array.from({ length: n + 1 }, (_, i) => point(i / n))
const spokes = (n, make) => Array.from({ length: n }, (_, i) => make((i * 360) / n))

// Built with Z up, then stood upright by `unit`.
const BUILDERS = {
  box: ({ Manifold }) => Manifold.cube([1, 1, 1], true),
  cylinder: ({ Manifold }) => Manifold.cylinder(1, 0.5, 0.5, SEGMENTS, true),
  sphere: ({ Manifold }) => Manifold.sphere(0.5, SEGMENTS),
  cone: ({ Manifold }) => Manifold.cylinder(1, 0.5, 0, SEGMENTS, true),
  tube: ({ CrossSection }) =>
    new CrossSection([ellipse(0.5)]).subtract(new CrossSection([ellipse(0.38)])).extrude(1, 0, 0, 1, true),
  ring: ({ CrossSection }) =>
    new CrossSection([ellipse(0.1, 24).map(([x, y]) => [x + 0.4, y])]).revolve(SEGMENTS),
  gear: ({ CrossSection }) =>
    new CrossSection([gearOutline()]).subtract(new CrossSection([ellipse(0.12)])).extrude(1, 0, 0, 1, true),
  hexagon: ({ Manifold }) => Manifold.cylinder(1, 0.5, 0.5, 6, true),
  wedge: ({ CrossSection }) =>
    new CrossSection([[[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5]]]).extrude(1, 0, 0, 1, true).rotate([90, 0, 0]),

  // Engineered shapes, for detail.
  casing: ({ Manifold }) => {
    // A box with every edge bevelled.
    const [a, b] = [1, 0.84]
    return Manifold.hull([[a, b, b], [b, a, b], [b, b, a]].map((s) => Manifold.cube(s, true)))
  },
  dome: (w) => spin(w, [[0, 0], ...curve(24, (t) => [0.5 * Math.cos((t * Math.PI) / 2), 0.5 * Math.sin((t * Math.PI) / 2)])]),
  nose: (w) => spin(w, [[0, 0], ...curve(28, (t) => [0.5 * (1 - t ** 1.9), t])]),
  adapter: ({ Manifold }) => Manifold.cylinder(1, 0.5, 0.3, SEGMENTS, true),
  bell: (w) => {
    // A rocket nozzle: narrow throat at the top, thin flared wall.
    const wall = (inset) => curve(28, (t) => [0.18 + 0.32 * t ** 0.65 - inset, 1 - t])
    return spin(w, [...wall(0), ...wall(0.035).reverse()])
  },
  ribbed: (w) =>
    spin(w, [
      [0, 0],
      ...Array.from({ length: 8 }, (_, i) => [[0.5, i / 8], [0.5, (i + 0.55) / 8], [0.43, (i + 0.6) / 8], [0.43, (i + 0.95) / 8]]).flat(),
      [0.5, 0.995], [0.5, 1], [0, 1],
    ]),
  flange: (w) => {
    const plate = spin(w, [[0.36, 0], [0.49, 0], [0.5, 0.06], [0.5, 0.5], [0.36, 0.5]])
    const bolts = spokes(16, (deg) => w.Manifold.cylinder(0.6, 0.026, 0.026, 6).translate([0.435, 0, 0.4]).rotate([0, 0, deg]))
    return w.Manifold.union([plate, ...bolts])
  },
  turbine: (w) => {
    // A ducted fan: thin outer duct, hub, and nine pitched blades.
    const duct = spin(w, [[0.468, 0], [0.49, 0], [0.5, 0.15], [0.5, 0.85], [0.49, 1], [0.468, 1]])
    const hub = spin(w, [[0, 0.05], [0.14, 0.05], [0.14, 0.8], [0.1, 1], [0, 1]])
    // The box is much flatter than it is wide, so a steep slope here is a normal blade pitch.
    const section = ellipse(1, 24).map(([c, t]) => [-(c * 0.05 * 5.5 + t * 0.06), c * 0.05])
    const blade = w.CrossSection.evenOdd([section])
      .extrude(0.36, 10, 0, [0.9, 2.1])
      .rotate([0, 90, 0])
      .translate([0.12, 0, 0.45])
    return w.Manifold.union([duct, hub, ...spokes(9, (deg) => blade.rotate([0, 0, deg]))])
  },
}

export const SHAPES = Object.keys(BUILDERS)
const cache = new Map()

/** The unit solid for a shape. Shared: never delete it. */
export function unitSolid(shape) {
  if (!cache.has(shape)) {
    const upright = BUILDERS[shape](wasm).rotate([-90, 0, 0])
    const { min, max } = upright.boundingBox()
    const centred = upright.translate(min.map((v, i) => -(v + max[i]) / 2))
    cache.set(shape, centred.scale(min.map((v, i) => 1 / (max[i] - v))))
  }
  return cache.get(shape)
}
