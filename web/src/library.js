// What the shelf offers: single parts, and models made from those same parts.
const CYAN = '#3fc8ff'
const BLUE = '#2f6bff'
const ICE = '#d6f4ff'
const AMBER = '#ffb347'

const part = (name, shape, size, position = [0, 0, 0], color = CYAN, extra = {}) => ({
  name, shape, size, position, color, ...extra,
})

const QUARTER_X = [Math.SQRT1_2, 0, 0, Math.SQRT1_2] // lay an upright part on its side, facing the viewer

function around(count, radius, make) {
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * 2 * Math.PI
    return make(i, Math.cos(a) * radius, Math.sin(a) * radius, a)
  })
}

const yaw = (a) => [0, Math.sin(-a / 2), 0, Math.cos(a / 2)]

function powerCore() {
  return [
    part('Base plate', 'cylinder', [100, 8, 100], [0, -14, 0], BLUE),
    part('Outer ring', 'tube', [100, 20, 100], [0, 0, 0]),
    ...around(8, 38, (i, x, z, a) =>
      part(`Coil ${i + 1}`, 'box', [16, 14, 10], [x, -3.2, z], AMBER, { quaternion: yaw(a) }),
    ),
    part('Inner ring', 'tube', [52, 16, 52], [0, -2.2, 0], ICE),
    part('Core housing', 'cylinder', [30, 14, 30], [0, -3.2, 0], BLUE),
    part('Energy cell', 'sphere', [24, 24, 24], [0, 6, 0], ICE),
  ]
}

function drone() {
  const arms = [[1, 1], [1, -1], [-1, 1], [-1, -1]]
  return [
    part('Body', 'hexagon', [60, 18, 60], [0, 0, 0], BLUE),
    part('Top shell', 'sphere', [44, 24, 44], [0, 8, 0]),
    part('Battery', 'box', [30, 12, 44], [0, -14, 0], AMBER),
    part('Camera', 'sphere', [16, 16, 16], [0, -6, 30], ICE),
    ...arms.flatMap(([x, z], i) => [
      part(`Arm ${i + 1}`, 'box', [62, 7, 9], [x * 40, 0, z * 40], CYAN, { quaternion: yaw(Math.atan2(z, x)) }),
      part(`Motor ${i + 1}`, 'cylinder', [18, 18, 18], [x * 62, 4, z * 62], BLUE),
      part(`Rotor guard ${i + 1}`, 'tube', [70, 6, 70], [x * 62, 14, z * 62]),
      part(`Rotor ${i + 1}`, 'box', [60, 2, 7], [x * 62, 13.5, z * 62], ICE, { quaternion: yaw(i * 0.7) }),
    ]),
  ]
}

function rocket() {
  return [
    part('Nose cone', 'cone', [40, 44, 40], [0, 111.8, 0], AMBER),
    part('Payload bay', 'cylinder', [40, 40, 40], [0, 70, 0], ICE),
    part('Fuel tank', 'cylinder', [40, 60, 40], [0, 20.2, 0]),
    part('Engine bay', 'cylinder', [44, 24, 44], [0, -21.6, 0], BLUE),
    part('Nozzle', 'cone', [36, 34, 36], [0, -44, 0], AMBER),
    ...around(4, 30, (i, x, z, a) =>
      part(`Fin ${i + 1}`, 'wedge', [30, 44, 4], [x, -12, z], BLUE, { quaternion: yaw(a) }),
    ),
    part('Window', 'cylinder', [14, 6, 14], [0, 72, 19], CYAN, { quaternion: QUARTER_X }),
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
  },
  Models: {
    core: { label: 'Power core', specs: powerCore },
    drone: { label: 'Drone', specs: drone },
    rocket: { label: 'Rocket', specs: rocket },
  },
}

export const findItem = (key) => SHELF.Parts[key] ?? SHELF.Models[key]
