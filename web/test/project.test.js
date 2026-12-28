import { Quaternion, Vector3 } from 'three'
import { beforeEach, expect, test } from 'vitest'
import { SHELF } from '../src/library.js'
import { Project } from '../src/project.js'

let project
const box = (size = [20, 20, 20], position) => [{ shape: 'box', size, position }]
beforeEach(() => (project = new Project()))

test('undo and redo step through actions', () => {
  project.checkpoint()
  const [id] = project.add(box())
  project.checkpoint()
  project.move([id], new Vector3(5, 0, 0))
  project.undo()
  expect(project.parts[0].position).toEqual([0, 0, 0])
  project.undo()
  expect(project.parts).toEqual([])
  expect(project.undo()).toBe(false)
  project.redo()
  project.redo()
  expect(project.parts[0].position).toEqual([5, 0, 0])
})

test('bounds follow rotation', () => {
  const ids = project.add(box([40, 10, 20]))
  project.rotate(ids, new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2))
  const size = project.bounds(ids).getSize(new Vector3())
  expect(size.x).toBeCloseTo(10)
  expect(size.y).toBeCloseTo(40)
})

test('scaling keeps the centre and respects the limits', () => {
  const ids = project.add([...box([20, 20, 20], [10, 0, 0]), ...box([20, 20, 20], [50, 0, 0])])
  expect(project.scale(ids, 2)).toBe(true)
  expect(project.parts.map((p) => p.position[0])).toEqual([-10, 70])
  expect(project.scale(ids, 1000)).toBe(false)
  expect(project.parts[0].size).toEqual([40, 40, 40])
})

test('a part dropped close to another clicks onto it', () => {
  project.add(box())
  const near = project.add(box(), [0, 24, 0])
  project.settle(near)
  expect(project.get(near)[0].position[1]).toBeCloseTo(19.8)
  const far = project.add(box(), [0, 60, 0])
  project.settle(far)
  expect(project.get(far)[0].position[1]).toBe(60)
})

test('nearly straight parts are straightened, others left alone', () => {
  const tilt = (deg) => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (deg * Math.PI) / 180)
  const ids = project.add(box())
  project.rotate(ids, tilt(84))
  project.settleRotation(ids)
  expect(new Quaternion().fromArray(project.parts[0].quaternion).angleTo(tilt(90))).toBeCloseTo(0, 5)
  project.rotate(ids, tilt(30))
  project.settleRotation(ids)
  expect(new Quaternion().fromArray(project.parts[0].quaternion).angleTo(tilt(120))).toBeCloseTo(0, 5)
})

test('join takes in a chain of touching parts, and split undoes it', () => {
  const [a] = project.add(box())
  project.add(box(), [20, 0, 0])
  project.add(box(), [40, 0, 0])
  project.add(box(), [200, 0, 0])
  expect(project.join([a])).toHaveLength(3)
  project.split(project.groupOf(a))
  expect(project.groupOf(a)).toEqual([a])
})

test('a saved project loads back the same', () => {
  for (const item of Object.values(SHELF.Models)) project.add(item.specs())
  const copy = new Project()
  copy.load(project.save())
  expect(copy.save()).toBe(project.save())
  const [id] = copy.add(box())
  expect(project.parts.some((p) => p.id === id || p.group === id)).toBe(false)
})

test('bad files are refused without losing work', () => {
  project.add(box())
  const good = JSON.parse(project.save())
  const broken = (change) => JSON.stringify({ ...good, parts: [{ ...good.parts[0], ...change }] })
  for (const text of [
    '{}', 'null', 'not json', broken({ shape: '__proto__' }), broken({ size: [1, 2] }), broken({ size: [1, 2, 1e9] }),
    broken({ position: [null, 0, 0] }), broken({ quaternion: [0, 0, 0, 0] }), broken({ color: 'url(x)' }),
    JSON.stringify({ ...good, parts: [null] }), JSON.stringify({ ...good, parts: [good.parts[0], good.parts[0]] }),
  ]) {
    expect(() => project.load(text), text).toThrow()
  }
  expect(project.parts).toHaveLength(1)
})
