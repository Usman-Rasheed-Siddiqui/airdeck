import { Quaternion, Vector3 } from 'three'
import { beforeEach, expect, test, vi } from 'vitest'
import { Controller } from '../src/controller.js'
import { Project } from '../src/project.js'

let zoomed, project, view, ui, controller, picked, hit, notes
const at = (x, y, pose = 'pinch', id = 1) => ({ id, x, y, pose })
const box = { shape: 'box', size: [20, 20, 20] }

beforeEach(() => {
  project = new Project()
  picked = null
  zoomed = 1
  hit = null
  notes = []
  const apart = new Map()
  view = {
    pick: () => picked,
    explodedBy: (id) => apart.get(project.parts.find((p) => p.id === id)?.group) ?? 0,
    explode: (ids, amount) => apart.set(project.get(ids)[0].group, Math.min(1, Math.max(0, amount))),
    pullDistance: () => 400,
    orbit: vi.fn(),
    zoom: vi.fn((f) => (zoomed *= f)),
    focus: vi.fn(),
    meet: (a, b) => project.bounds(a).intersectsBox(project.bounds(b)),
    level: () => new Vector3(),
    turn: (dx) => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), dx / 100),
    shift: (dx, dy) => new Vector3(dx, -dy, 0),
    pointAt: () => [0, 0, 0],
  }
  ui = { hit: () => hit }
  controller = new Controller({ project, view, ui, notify: (t) => notes.push(t) })
})

test('pulling an item off the shelf places it where it is dropped', () => {
  hit = { shelf: { specs: () => [box] }, onShelf: true }
  controller.update([at(0, 0)])
  hit = null
  controller.update([at(100, 0)])
  controller.update([at(100, 0, 'open')])
  expect(project.parts).toHaveLength(1)
  expect(project.parts[0].position[0]).toBe(100)
  project.undo()
  expect(project.parts).toHaveLength(0)
})

test('tapping shelf items puts them side by side, resting on the floor', () => {
  for (let i = 0; i < 2; i++) {
    hit = { shelf: { specs: () => [box] }, onShelf: true }
    controller.update([at(0, 0)])
    controller.update([at(0, 0, 'open')])
  }
  expect(project.parts.map((p) => p.position)).toEqual([[0, 10, 0], [35, 10, 0]])
})

test('a held pinch presses a button once', () => {
  const press = vi.fn()
  hit = { press }
  for (let i = 0; i < 10; i++) controller.update([at(i * 20, 0)])
  expect(press).toHaveBeenCalledTimes(1)
})

test('pinch turns, fist moves, and each drag is one undo step', () => {
  ;[picked] = project.add([box])
  for (const x of [0, 20, 40, 60]) controller.update([at(x, 0)])
  controller.update([at(60, 0, 'open')])
  expect(project.parts[0].quaternion[1]).toBeGreaterThan(0.2)
  expect(project.parts[0].position).toEqual([0, 0, 0])
  for (const x of [0, 20, 40]) controller.update([at(x, 0, 'fist')])
  controller.update([at(40, 0, 'open')])
  expect(project.parts[0].position[0]).toBeCloseTo(40)
  project.undo()
  expect(project.parts[0].position[0]).toBeCloseTo(0)
  project.undo()
  expect(project.parts[0].quaternion).toEqual([0, 0, 0, 1])
  expect(project.undo()).toBe(false)
})

test('a small tremble changes nothing', () => {
  ;[picked] = project.add([box])
  controller.update([at(0, 0, 'fist')])
  controller.update([at(5, 0, 'fist')])
  controller.update([at(5, 0, 'open')])
  expect(project.parts[0].position).toEqual([0, 0, 0])
  expect(project.undo()).toBe(false)
})

test('dropping on the shelf deletes, and undo restores', () => {
  ;[picked] = project.add([box])
  controller.update([at(300, 0, 'fist')])
  hit = { onShelf: true }
  controller.update([at(0, 0, 'fist')])
  controller.update([at(0, 0, 'open')])
  expect(project.parts).toHaveLength(0)
  project.undo()
  expect(project.parts).toHaveLength(1)
})

test('two fists take a group apart and put it back', () => {
  const ids = project.add([box, { ...box, position: [30, 0, 0] }])
  picked = ids[0]
  const pull = (gap) => controller.update([at(0, 0, 'fist'), at(gap, 0, 'fist', 2)])
  pull(100)
  pull(500)
  expect(view.explodedBy(ids[0])).toBe(1)
  pull(100)
  expect(view.explodedBy(ids[0])).toBe(0)
})

test('once apart, a single part is grabbed on its own', () => {
  const ids = project.add([box, { ...box, position: [60, 0, 0] }])
  view.explode(ids, 1)
  picked = ids[1]
  controller.update([at(0, 0, 'fist')])
  controller.update([at(50, 0, 'fist')])
  expect(controller.selected).toEqual([ids[1]])
  expect(project.parts[0].position[0]).toBe(0)
})

test('a single part explains why it cannot come apart', () => {
  ;[picked] = project.add([box])
  controller.update([at(0, 0, 'fist'), at(100, 0, 'fist', 2)])
  controller.update([at(0, 0, 'fist'), at(200, 0, 'fist', 2)])
  expect(notes[0]).toMatch('single part')
})

test('pinching empty space looks around; a tap there deselects', () => {
  controller.select(project.add([box]))
  controller.update([at(0, 0)])
  controller.update([at(50, 0)])
  controller.update([at(50, 0, 'open')])
  expect(view.orbit).toHaveBeenCalled()
  expect(controller.selected).toHaveLength(1)
  controller.update([at(0, 0)])
  controller.update([at(0, 0, 'open')])
  expect(controller.selected).toEqual([])
})

// ---------- Hands, which also report the gap between thumb and finger ----------

const hand = (x, pose, gap, id = 1) => ({ id, x, y: 0, pose, gap })
/** Play gaps at 30 frames a second, one list per hand. */
let clock = 0
function play(frames) {
  for (const f of frames) controller.update(f, (clock += 33))
}
const between = (from, to, n = 10) => Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n)
const pose = (gap) => (gap < 0.3 ? 'pinch' : 'open')

test('opening one hand zooms in, closing it zooms out, and sizes never change', () => {
  ;[picked] = project.add([box])
  const before = project.save()
  play(between(0.2, 1.2).map((g) => [hand(0, pose(g), g)]))
  expect(zoomed).toBeLessThan(0.4) // a shorter camera distance
  play(between(1.2, 0.2).map((g) => [hand(0, pose(g), g)]))
  expect(zoomed).toBeCloseTo(1, 1)
  expect(project.save()).toBe(before)
})

test('a resting hand does not zoom', () => {
  play(between(0, 60, 60).map((i) => [hand(i, 'open', 0.9 + 0.08 * Math.sin(i))]))
  expect(view.zoom).not.toHaveBeenCalled()
})

test('pinching to turn leaves the zoom as it was, before and after', () => {
  ;[picked] = project.add([box])
  play(between(1.2, 0.2).map((g) => [hand(0, pose(g), g)]))
  play(between(0, 100).map((x) => [hand(x, 'pinch', 0.2)]))
  play(between(0.2, 1.2).map((g) => [hand(100, pose(g), g)]))
  expect(project.parts[0].quaternion[1]).not.toBe(0)
  expect(zoomed).toBeCloseTo(1, 1)
})

test('a shelf item is held by a pinch and dropped the moment it opens, without zooming', () => {
  hit = { shelf: { specs: () => [box] }, onShelf: true }
  play([[hand(0, 'pinch', 0.2)]])
  hit = null
  play(between(0, 100).map((x) => [hand(x, 'pinch', 0.2)]))
  play([[hand(100, 'open', 0.7)]])
  expect(controller.action).toBe(null)
  expect(project.parts[0].position[0]).toBe(100)
  play(between(0.7, 1.2).map((g) => [hand(100, 'open', g)]))
  expect(zoomed).toBe(1)
})

test('an item opened while still over the shelf lands on the stage', () => {
  hit = { shelf: { specs: () => [box] }, onShelf: true }
  play(between(0, 40).map((x) => [hand(x, 'pinch', 0.2)]))
  play([[hand(40, 'open', 0.8)]])
  expect(project.parts.map((p) => p.position)).toEqual([[0, 10, 0]])
})

test('bringing two held items together joins them in one undo step', () => {
  const [a] = project.add([box])
  const [b] = project.add([box], [200, 0, 0])
  view.pick = (x) => (x < 100 ? a : b)
  const hold = (x, y) => [hand(x, 'pinch', 0.2), hand(y, 'pinch', 0.2, 2)]
  play(between(0, 100).map((d) => hold(d, 200 - d)))
  expect(project.groupOf(a)).toEqual([a, b])
  expect(project.parts[1].position[0] - project.parts[0].position[0]).toBeCloseTo(19.8)
  expect(notes).toEqual(['Joined.'])
  // Letting go must not break the new item open.
  play(between(0.2, 1.2).map((g) => [hand(90, 'open', g), hand(110, 'open', g, 2)]))
  expect(view.explodedBy(a)).toBe(0)
  project.undo()
  expect(project.groupOf(a)).toEqual([a])
  expect(project.parts[1].position[0]).toBe(200)
})

test.each([['pinch', 'pinch'], ['fist', 'fist'], ['pinch', 'fist'], ['open', 'open']])(
  'both hands pulling apart (%s and %s) open an item',
  (left, right) => {
    const ids = project.add([box, { ...box, position: [30, 0, 0] }])
    picked = ids[0]
    const gap = left === 'open' ? 1 : 0.2
    play(between(50, 400, 20).map((d) => [hand(-d, left, gap), hand(d, right, gap, 2)]))
    expect(view.explodedBy(ids[0])).toBeGreaterThan(0.9)
    expect(zoomed).toBe(1)
  },
)

test('both hands opening their pinches on the spot open an item', () => {
  const ids = project.add([box, { ...box, position: [30, 0, 0] }])
  picked = ids[0]
  play([[hand(-50, 'pinch', 0.2), hand(50, 'pinch', 0.2, 2)]])
  play(between(0.3, 1.4).map((g) => [hand(-50, 'open', g), hand(50, 'open', g, 2)]))
  expect(view.explodedBy(ids[0])).toBeGreaterThan(0.6)
})

test('open hands coming back together do not close it again', () => {
  const ids = project.add([box, { ...box, position: [30, 0, 0] }])
  picked = ids[0]
  play([...between(50, 400, 20), ...between(400, 50, 20)].map((d) => [hand(-d, 'open', 1), hand(d, 'open', 1, 2)]))
  expect(view.explodedBy(ids[0])).toBeGreaterThan(0.9)
})

test('a slow zoom out is kept when the hand then starts to turn something', () => {
  ;[picked] = project.add([box])
  play(between(1.2, 0.2, 40).map((g) => [hand(0, pose(g), g)]))
  const after = zoomed
  expect(after).toBeGreaterThan(2)
  play(between(0, 100).map((x) => [hand(x, 'pinch', 0.2)]))
  expect(zoomed).toBeCloseTo(after, 1)
})
