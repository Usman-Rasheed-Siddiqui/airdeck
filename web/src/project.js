// What has been built: solid parts in millimetres, arranged in groups. No drawing code.
import { Box3, Quaternion, Vector3 } from 'three'
import { SHAPES } from './shapes.js'

export const MIN_SIZE = 1
export const MAX_SIZE = 1000
const LIMIT = 5000 // furthest a part may be from the origin
const MAX_PARTS = 500
const UNDO_STEPS = 100
const MAGNET = 6 // parts closer than this snap together when dropped
const BITE = 0.2 // snapped parts overlap slightly so they fuse into one solid
const ANGLE_SNAP = (12 * Math.PI) / 180

const vec = (a) => new Vector3().fromArray(a)
const quat = (a) => new Quaternion().fromArray(a)

export class Project {
  constructor() {
    this.parts = []
    this.nextId = 1
    this.undone = []
    this.done = []
    this.version = 0
  }

  /** Call once before each user action, so undo steps match what the user did. */
  checkpoint() {
    this.done.push(this.save())
    if (this.done.length > UNDO_STEPS) this.done.shift()
    this.undone = []
  }

  undo() {
    return this.#step(this.done, this.undone)
  }

  redo() {
    return this.#step(this.undone, this.done)
  }

  #step(from, to) {
    if (!from.length) return false
    to.push(this.save())
    this.#restore(JSON.parse(from.pop()))
    return true
  }

  get(ids) {
    return this.parts.filter((p) => ids.includes(p.id))
  }

  groupOf(id) {
    const part = this.parts.find((p) => p.id === id)
    return part ? this.parts.filter((p) => p.group === part.group).map((p) => p.id) : []
  }

  /** Add parts as one group centred on `at`; returns their ids. */
  add(specs, at = [0, 0, 0]) {
    if (this.parts.length + specs.length > MAX_PARTS) return []
    const group = this.nextId++
    const added = specs.map((s) => ({
      id: this.nextId++,
      group,
      name: s.name ?? s.shape,
      shape: s.shape,
      size: [...s.size],
      position: (s.position ?? [0, 0, 0]).map((v, i) => v + at[i]),
      quaternion: [...(s.quaternion ?? [0, 0, 0, 1])],
      color: s.color ?? '#3fc8ff',
      hole: Boolean(s.hole),
    }))
    this.parts.push(...added)
    this.version++
    return added.map((p) => p.id)
  }

  remove(ids) {
    this.parts = this.parts.filter((p) => !ids.includes(p.id))
    this.version++
  }

  duplicate(ids) {
    const width = this.bounds(ids).getSize(new Vector3()).x
    return this.add(this.get(ids), [width + 10, 0, 0])
  }

  bounds(ids) {
    const box = new Box3()
    for (const p of this.get(ids)) {
      const q = quat(p.quaternion)
      const half = new Vector3()
      ;['x', 'y', 'z'].forEach((axis, i) => {
        const arm = new Vector3()
        arm[axis] = p.size[i] / 2
        arm.applyQuaternion(q)
        half.add(new Vector3(Math.abs(arm.x), Math.abs(arm.y), Math.abs(arm.z)))
      })
      const c = vec(p.position)
      box.union(new Box3(c.clone().sub(half), c.clone().add(half)))
    }
    return box
  }

  move(ids, delta) {
    for (const p of this.get(ids)) {
      p.position = vec(p.position).add(delta).clampScalar(-LIMIT, LIMIT).toArray()
    }
    this.version++
  }

  rotate(ids, rotation) {
    const centre = this.bounds(ids).getCenter(new Vector3())
    for (const p of this.get(ids)) {
      p.position = vec(p.position).sub(centre).applyQuaternion(rotation).add(centre).toArray()
      p.quaternion = quat(p.quaternion).premultiply(rotation).normalize().toArray()
    }
    this.version++
  }

  /** Scale evenly about the centre. Refused if any part would leave the size limits. */
  scale(ids, factor) {
    const parts = this.get(ids)
    const fits = (s) => s * factor >= MIN_SIZE && s * factor <= MAX_SIZE
    if (!parts.length || !parts.every((p) => p.size.every(fits))) return false
    const centre = this.bounds(ids).getCenter(new Vector3())
    for (const p of parts) {
      p.size = p.size.map((s) => s * factor)
      p.position = vec(p.position).sub(centre).multiplyScalar(factor).add(centre).toArray()
    }
    this.version++
    return true
  }

  setSize(id, axis, mm) {
    const part = this.parts.find((p) => p.id === id)
    if (!part || !Number.isFinite(mm)) return
    part.size[axis] = Math.min(MAX_SIZE, Math.max(MIN_SIZE, mm))
    this.version++
  }

  toggleHole(ids) {
    const parts = this.get(ids)
    const hole = !parts.every((p) => p.hole)
    for (const p of parts) p.hole = hole
    this.version++
  }

  /** Join the group with every group touching it. Returns the joined ids. */
  join(ids) {
    const group = this.get(ids)[0]?.group
    if (group === undefined) return ids
    let joined = this.groupOf(ids[0])
    for (let grew = true; grew; ) {
      const reach = this.get(joined).map((p) => this.bounds([p.id]).expandByScalar(0.5))
      const touching = this.parts.filter(
        (p) => p.group !== group && reach.some((b) => b.intersectsBox(this.bounds([p.id]))),
      )
      grew = touching.length > 0
      const groups = new Set(touching.map((p) => p.group))
      for (const p of this.parts) if (groups.has(p.group)) p.group = group
      joined = this.groupOf(ids[0])
    }
    this.version++
    return joined
  }

  /**
   * Bring group `b` against group `a` and join them. `overlap(partsA, partsB)` gives the shared volume,
   * which shows whether they really meet: two round shapes can have touching boxes and still miss.
   */
  dock(a, b, overlap) {
    const [boxA, boxB] = [this.bounds(a), this.bounds(b)]
    const [sizeA, sizeB] = [boxA, boxB].map((x) => x.getSize(new Vector3()).toArray())
    const away = boxB.getCenter(new Vector3()).sub(boxA.getCenter(new Vector3())).toArray()
    const half = away.map((_, i) => (sizeA[i] + sizeB[i]) / 2)
    const least = away.map((_, i) => Math.min(sizeA[i], sizeB[i]))
    const axis = [0, 1, 2].reduce((m, i) => (Math.abs(away[i]) / half[i] > Math.abs(away[m]) / half[m] ? i : m))
    const side = away[axis] < 0 ? -1 : 1
    const face = least.reduce((area, s, i) => (i === axis ? area : area * s), 1)

    // Keep where the user put it if that holds; otherwise centre it, then press it in further.
    let firm = false
    for (const [depth, centred] of [[BITE, false], [BITE, true], [0.12 * least[axis], true], [0.35 * least[axis], true], [0.7 * least[axis], true], [0.9 * least[axis], true]]) {
      const goal = away.map((v, i) => {
        if (i === axis) return side * (half[i] - depth)
        const reach = centred ? 0 : half[i] - 0.35 * least[i]
        return Math.min(reach, Math.max(-reach, v))
      })
      const now = this.bounds(b).getCenter(new Vector3()).sub(boxA.getCenter(new Vector3()))
      this.move(b, vec(goal).sub(now))
      firm = overlap(this.get(a), this.get(b)) >= 0.05 * face * Math.min(depth, 0.05 * least[axis])
      if (firm) break
    }
    const { group } = this.get(a)[0]
    for (const p of this.get(b)) p.group = group
    this.version++
    return { ids: this.groupOf(a[0]), firm }
  }

  split(ids) {
    for (const p of this.get(ids)) p.group = this.nextId++
    this.version++
  }

  /** Tidy up after a drag: whole millimetres, then click onto a neighbour. */
  settle(ids) {
    const parts = this.get(ids)
    if (!parts.length) return
    const first = vec(parts[0].position)
    this.move(ids, first.clone().round().sub(first))

    const box = this.bounds(ids)
    let best = null
    for (const other of this.parts) {
      if (ids.includes(other.id)) continue
      const b = this.bounds([other.id])
      for (const axis of ['x', 'y', 'z']) {
        const [u, v] = ['x', 'y', 'z'].filter((a) => a !== axis)
        if (![u, v].every((a) => box.min[a] < b.max[a] && box.max[a] > b.min[a])) continue
        const below = b.min[axis] - box.max[axis]
        const above = box.min[axis] - b.max[axis]
        const gap = Math.max(below, above)
        if (gap < 0 || gap > MAGNET || (best && gap >= best.gap)) continue
        best = { gap, axis, shift: below > above ? gap + BITE : -(gap + BITE) }
      }
    }
    if (best) this.move(ids, new Vector3().setComponent('xyz'.indexOf(best.axis), best.shift))
  }

  /** Straighten to the nearest right angle if already close to it. */
  settleRotation(ids) {
    const part = this.get(ids)[0]
    if (!part) return
    const q = quat(part.quaternion)
    const nearest = RIGHT_ANGLES.reduce((a, b) => (q.angleTo(a) <= q.angleTo(b) ? a : b))
    if (q.angleTo(nearest) < ANGLE_SNAP) this.rotate(ids, nearest.clone().multiply(q.invert()))
  }

  save() {
    return JSON.stringify({ app: 'airdeck', format: 1, parts: this.parts })
  }

  /** Load a saved project. Throws, changing nothing, if the file is not valid. */
  load(text) {
    const data = JSON.parse(text)
    const list = (v, n, test) => Array.isArray(v) && v.length === n && v.every((x) => Number.isFinite(x) && test(x))
    const valid = (p) =>
      p !== null &&
      typeof p === 'object' &&
      Number.isSafeInteger(p.id) &&
      Number.isSafeInteger(p.group) &&
      typeof p.name === 'string' &&
      SHAPES.includes(p.shape) &&
      list(p.size, 3, (x) => x >= MIN_SIZE && x <= MAX_SIZE) &&
      list(p.position, 3, (x) => Math.abs(x) <= LIMIT) &&
      list(p.quaternion, 4, (x) => Math.abs(x) <= 1.001) &&
      Math.abs(Math.hypot(...p.quaternion) - 1) < 0.01 &&
      /^#[0-9a-f]{6}$/i.test(p.color) &&
      typeof p.hole === 'boolean'
    const parts = data?.parts
    if (data?.app !== 'airdeck' || data.format !== 1 || !Array.isArray(parts) || parts.length > MAX_PARTS || !parts.every(valid))
      throw new Error('This is not an AirDeck project file.')
    if (new Set(parts.map((p) => p.id)).size !== parts.length) throw new Error('The project file has repeated parts.')
    this.#restore(data)
  }

  #restore({ parts }) {
    this.parts = parts
    this.nextId = Math.max(this.nextId, ...parts.map((p) => Math.max(p.id, p.group) + 1))
    this.version++
  }
}

const RIGHT_ANGLES = (() => {
  const found = []
  const axis = (x, y, z) => new Vector3(x, y, z)
  const turn = (a, n) => new Quaternion().setFromAxisAngle(a, (n * Math.PI) / 2)
  for (let x = 0; x < 4; x++)
    for (let y = 0; y < 4; y++)
      for (let z = 0; z < 4; z++) {
        const q = turn(axis(1, 0, 0), x).multiply(turn(axis(0, 1, 0), y)).multiply(turn(axis(0, 0, 1), z))
        if (!found.some((f) => f.angleTo(q) < 0.01)) found.push(q)
      }
  return found
})()
