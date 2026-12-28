import { beforeAll, expect, test } from 'vitest'
import { overlap, toGLB, toSTL } from '../src/exporter.js'
import { SHELF } from '../src/library.js'
import { Project } from '../src/project.js'
import { SHAPES, loadSolids, unitSolid } from '../src/shapes.js'

beforeAll(async () => {
  await loadSolids()
  // GLTFExporter uses FileReader, which Node does not have.
  globalThis.FileReader ??= class {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((result) => {
        this.result = result
        this.onloadend?.()
      })
    }
  }
})

const parts = (specs) => {
  const project = new Project()
  project.add(specs)
  return project.parts
}

function readSTL(buffer) {
  const view = new DataView(buffer)
  const count = view.getUint32(80, true)
  expect(buffer.byteLength).toBe(84 + count * 50)
  const triangles = []
  for (let t = 0; t < count; t++) {
    const at = (i) => view.getFloat32(84 + t * 50 + 12 + i * 4, true)
    triangles.push([0, 3, 6].map((k) => [at(k), at(k + 1), at(k + 2)]))
  }
  return triangles
}

/** Every edge must be shared by exactly two triangles running opposite ways. */
function openEdges(triangles) {
  const edges = new Map()
  for (const tri of triangles)
    for (let i = 0; i < 3; i++) {
      const [a, b] = [tri[i].join(), tri[(i + 1) % 3].join()]
      if (a === b) continue
      const forward = a < b
      const key = forward ? `${a}|${b}` : `${b}|${a}`
      edges.set(key, (edges.get(key) ?? 0) + (forward ? 1 : -1))
    }
  return [...edges.values()].filter((n) => n !== 0).length
}

const volume = (triangles) =>
  triangles.reduce((sum, [a, b, c]) => {
    const cross = [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]]
    return sum + (a[0] * cross[0] + a[1] * cross[1] + a[2] * cross[2]) / 6
  }, 0)

test.each(SHAPES)('%s fills a unit box and is solid', (shape) => {
  const { min, max } = unitSolid(shape).boundingBox()
  for (let i = 0; i < 3; i++) {
    expect(min[i]).toBeCloseTo(-0.5, 5)
    expect(max[i]).toBeCloseTo(0.5, 5)
  }
  expect(unitSolid(shape).volume()).toBeGreaterThan(0.05)
})

test('cones point up', () => {
  const top = unitSolid('cone').trimByPlane([0, 1, 0], 0)
  expect(top.volume()).toBeLessThan(unitSolid('cone').volume() / 4)
})

test('STL is in millimetres, Z up, on the bed', async () => {
  const { data, size, pieces } = await toSTL(parts([{ shape: 'box', size: [30, 50, 10], position: [100, 200, 5] }]))
  const points = readSTL(data).flat()
  const range = (i) => [Math.min(...points.map((p) => p[i])), Math.max(...points.map((p) => p[i]))]
  expect([range(0), range(1), range(2)]).toEqual([[-15, 15], [-5, 5], [0, 50]])
  expect(size.map(Math.round)).toEqual([30, 10, 50])
  expect(pieces).toBe(1)
})

test('overlaps are fused and holes are cut', async () => {
  const cube = { shape: 'box', size: [20, 20, 20] }
  const fused = await toSTL(parts([cube, { ...cube, position: [10, 0, 0] }]))
  expect(fused.volume).toBeCloseTo(30 * 20 * 20, 1)
  const drilled = await toSTL(parts([cube, { shape: 'box', size: [10, 30, 10], hole: true }]))
  expect(drilled.volume).toBeCloseTo(20 ** 3 - 10 * 10 * 20, 1)
  expect(volume(readSTL(drilled.data))).toBeCloseTo(drilled.volume, 0)
})

test('loose pieces are counted', async () => {
  const cube = { shape: 'box', size: [20, 20, 20] }
  expect((await toSTL(parts([cube, { ...cube, position: [50, 0, 0] }]))).pieces).toBe(2)
})

test('nothing to export is explained', async () => {
  const cube = { shape: 'box', size: [20, 20, 20] }
  await expect(toSTL([])).rejects.toThrow('at least one solid')
  await expect(toSTL(parts([cube, { ...cube, size: [30, 30, 30], hole: true }]))).rejects.toThrow('Nothing is left')
})

test.each(Object.entries(SHELF.Models))('%s prints as one watertight piece', async (_, item) => {
  const { data, pieces, volume: expected } = await toSTL(parts(item.specs()))
  const triangles = readSTL(data)
  expect(openEdges(triangles)).toBe(0)
  expect(volume(triangles) / expected).toBeCloseTo(1, 2)
  expect(pieces).toBe(1)
})

test('GLB keeps every part by name, in metres', async () => {
  const drone = SHELF.Models.drone.specs()
  const glb = await toGLB(parts(drone))
  const view = new DataView(glb)
  expect(view.getUint32(0, true)).toBe(0x46546c67)
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, view.getUint32(12, true))))
  const names = json.nodes.filter((n) => n.mesh !== undefined).map((n) => n.name)
  expect(names).toHaveLength(drone.length)
  expect(json.nodes.some((n) => n.scale?.[0] === 0.001 || n.matrix?.[0] === 0.001)).toBe(true)
})

test.each([
  ['box', 'box', [70, 15, 5]],
  ['sphere', 'sphere', [70, 18, 18]],
  ['cone', 'ring', [5, 90, 0]],
  ['turbine', 'dome', [-80, 10, 4]],
])('joining a %s and a %s makes one printable piece', async (first, second, at) => {
  const project = new Project()
  const a = project.add([{ shape: first, size: [40, 40, 40] }])
  const b = project.add([{ shape: second, size: [40, 40, 40] }], at)
  expect(project.dock(a, b, overlap).firm).toBe(true)
  expect((await toSTL(project.parts)).pieces).toBe(1)
})
