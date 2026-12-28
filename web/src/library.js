import { Quaternion } from 'three'

// What the shelf offers: single parts, and models made from those same parts.
// Mostly one family of blues, with amber kept for the parts that carry power or heat.
const CYAN = '#4fc3f7'
const BLUE = '#2b7fd4'
const ICE = '#a9dcf5'
const AMBER = '#ff9a3d'

const part = (name, shape, size, position = [0, 0, 0], color = CYAN, extra = {}) => ({
  name, shape, size, position, color, ...extra,
})

const ON_SIDE = [Math.SQRT1_2, 0, 0, Math.SQRT1_2] // lays an upright part down, facing the viewer
const FLIPPED = [1, 0, 0, 0]

function around(count, radius, make, from = 0) {
  return Array.from({ length: count }, (_, i) => {
    const a = from + (i / count) * 2 * Math.PI
    return make(i, Math.cos(a) * radius, Math.sin(a) * radius, a)
  })
}

const yaw = (a) => [0, Math.sin(-a / 2), 0, Math.cos(a / 2)]
/** Lies along the circle it is placed on, like a winding on a ring. */
const tangent = (a) => new Quaternion(...yaw(a)).multiply(new Quaternion(...ON_SIDE)).toArray()

// Neighbouring parts overlap slightly on purpose, so each model prints as one piece.

function powerCore() {
  return [
    part('Back plate', 'cylinder', [120, 6, 120], [0, -14, 0], BLUE),
    part('Outer casing', 'tube', [120, 22, 120], [0, 1, 0], BLUE),
    part('Bolted flange', 'flange', [120, 8, 120], [0, 15, 0], ICE),
    ...around(10, 36, (i, x, z, a) => part(`Coil ${i + 1}`, 'ribbed', [12, 17, 12], [x, -5.4, z], AMBER, { quaternion: tangent(a) })),
    ...around(10, 36, (i, x, z, a) => part(`Clamp ${i + 1}`, 'casing', [22, 5, 6], [x, 2.4, z], ICE, { quaternion: yaw(a) })),
    part('Inner ring', 'tube', [56, 16, 56], [0, -3.2, 0]),
    part('Stator', 'turbine', [42.8, 9, 42.8], [0, 0, 0], ICE),
    part('Reactor hub', 'ribbed', [16, 16, 16], [0, -3.2, 0], AMBER),
    part('Lens', 'dome', [22, 10, 22], [0, 8.8, 0], ICE),
    ...around(4, 60, (i, x, z, a) => part(`Connector ${i + 1}`, 'casing', [14, 12, 18], [x, 0, z], CYAN, { quaternion: yaw(a) }), Math.PI / 4),
  ]
}

function drone() {
  const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]]
  return [
    part('Fuselage', 'casing', [58, 16, 84], [0, 0, 0], BLUE),
    part('Canopy', 'dome', [40, 14, 60], [0, 14.5, 0], ICE),
    part('Lower frame', 'casing', [44, 8, 66], [0, -11, 0]),
    part('Battery', 'casing', [30, 10, 46], [0, -19.5, 0], AMBER),
    part('Gimbal mount', 'ribbed', [14, 10, 14], [0, -9, 36], BLUE),
    part('Camera', 'sphere', [18, 18, 18], [0, -20, 36], ICE),
    part('Camera lens', 'cylinder', [10, 8, 10], [0, -20, 45], AMBER, { quaternion: ON_SIDE }),
    ...corners.flatMap(([x, z], i) => [
      part(`Arm ${i + 1}`, 'casing', [78, 8, 11], [x * 46, 1, z * 46], BLUE, { quaternion: yaw(Math.atan2(z, x)) }),
      part(`Motor ${i + 1}`, 'ribbed', [22, 18, 22], [x * 71, 8, z * 71], AMBER),
      part(`Ducted fan ${i + 1}`, 'turbine', [88, 12, 88], [x * 71, 20, z * 71]),
      part(`Fan cap ${i + 1}`, 'dome', [17, 7, 17], [x * 71, 29.2, z * 71], ICE),
      part(`Leg ${i + 1}`, 'cylinder', [4, 26, 4], [x * 18, -26, z * 24]),
    ]),
    ...[-1, 1].flatMap((x, i) => [
      part(`Skid ${i + 1}`, 'cylinder', [5, 84, 5], [x * 18, -40, 0], ICE, { quaternion: ON_SIDE }),
      part(`Antenna ${i + 1}`, 'cylinder', [2.4, 34, 2.4], [x * 14, 22, -34], ICE),
    ]),
  ]
}

function rocket() {
  return [
    part('Nose cone', 'nose', [40, 60, 40], [0, 130, 0], ICE),
    part('Payload flange', 'flange', [47, 6, 47], [0, 99, 0]),
    part('Payload bay', 'cylinder', [40, 36, 40], [0, 82.1, 0], BLUE),
    part('Window frame', 'tube', [15, 5, 15], [0, 84, 19.5], ICE, { quaternion: ON_SIDE }),
    part('Window', 'cylinder', [11.8, 4, 11.8], [0, 84, 19.5], AMBER, { quaternion: ON_SIDE }),
    part('Interstage', 'ribbed', [42, 14, 42], [0, 57.3, 0], ICE),
    part('Fuel tank', 'cylinder', [40, 70, 40], [0, 15.5, 0]),
    part('Upper band', 'tube', [42.5, 3, 42.5], [0, 36, 0], ICE),
    part('Lower band', 'tube', [42.5, 3, 42.5], [0, -4, 0], ICE),
    part('Fuel line', 'cylinder', [4, 84, 4], [0, 18, 21], ICE),
    part('Engine flange', 'flange', [48, 8, 48], [0, -19, 0], BLUE, { quaternion: FLIPPED }),
    part('Thrust frame', 'adapter', [40, 16, 40], [0, -27, 0], BLUE, { quaternion: FLIPPED }),
    ...around(4, 14, (i, x, z) => part(`Turbopump ${i + 1}`, 'ribbed', [8, 15, 8], [x, -30, z], ICE), Math.PI / 4),
    part('Main engine', 'bell', [34, 36, 34], [0, -51, 0], AMBER),
    ...[-1, 1].flatMap((x, i) => [
      part(`Booster ${i + 1}`, 'cylinder', [16, 70, 16], [x * 27, -5, 0], BLUE),
      part(`Booster nose ${i + 1}`, 'nose', [16, 22, 16], [x * 27, 40.8, 0], ICE),
      part(`Booster engine ${i + 1}`, 'bell', [14, 17, 14], [x * 27, -47.5, 0], AMBER),
    ]),
    ...around(4, 30.4, (i, x, z, a) => part(`Fin ${i + 1}`, 'wedge', [22, 46, 3], [x, -11, z], BLUE, { quaternion: yaw(a) }), Math.PI / 4),
  ]
}

const single = (label, shape, size) => ({ label, specs: () => [part(label, shape, size)] })

export const SHELF = {
  Parts: {
    box: single('Box', 'box', [40, 40, 40]),
    cylinder: single('Cylinder', 'cylinder', [40, 40, 40]),
    sphere: single('Sphere', 'sphere', [40, 40, 40]),
    cone: single('Cone', 'cone', [40, 50, 40]),
    tube: single('Tube', 'tube', [50, 40, 50]),
    ring: single('Ring', 'ring', [60, 12, 60]),
    gear: single('Gear', 'gear', [60, 12, 60]),
    hexagon: single('Hexagon', 'hexagon', [46, 20, 40]),
    wedge: single('Wedge', 'wedge', [40, 40, 40]),
    casing: single('Casing', 'casing', [50, 30, 40]),
    dome: single('Dome', 'dome', [44, 22, 44]),
    flange: single('Flange', 'flange', [60, 8, 60]),
    turbine: single('Turbine', 'turbine', [70, 14, 70]),
    bell: single('Engine bell', 'bell', [44, 46, 44]),
  },
  Models: {
    core: { label: 'Power core', specs: powerCore },
    drone: { label: 'Drone', specs: drone },
    rocket: { label: 'Rocket', specs: rocket },
  },
}

export const findItem = (key) => SHELF.Parts[key] ?? SHELF.Models[key]
