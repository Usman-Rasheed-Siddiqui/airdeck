import { Quaternion, Vector3 } from 'three'
import { beforeEach, expect, test, vi } from 'vitest'
import { Controller } from '../src/controller.js'
import { Project } from '../src/project.js'

let project, view, ui, controller, picked, hit, notes
const at = (x, y, pose = 'pinch', id = 1) => ({ id, x, y, pose })
const box = { shape: 'box', size: [20, 20, 20] }

beforeEach(() => {
  project = new Project()
  picked = null
  hit = null
  notes = []
  const apart = new Map()
  view = {
    pick: () => picked,
    explodedBy: (id) => apart.get(project.parts.find((p) => p.id === id)?.group) ?? 0,
    explode: (ids, amount) => apart.set(project.get(ids)[0].group, Math.min(1, Math.max(0, amount))),
    pullDistance: () => 400,
    orbit: vi.fn(),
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

test('two pinches resize, and lifting one hand first does nothing more', () => {
  ;[picked] = project.add([box])
  controller.update([at(0, 0), at(100, 0, 'pinch', 2)])
  controller.update([at(0, 0), at(200, 0, 'pinch', 2)])
  expect(project.parts[0].size[0]).toBeCloseTo(40)
  const before = project.save()
  controller.update([at(0, 0), at(200, 0, 'open', 2)])
  controller.update([at(90, 0), at(200, 0, 'open', 2)])
  expect(project.save()).toBe(before)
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
