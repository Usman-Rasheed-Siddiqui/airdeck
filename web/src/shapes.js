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
