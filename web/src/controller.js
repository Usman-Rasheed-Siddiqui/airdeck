// What hands (or the mouse) do to the project. Pointers are { id, x, y, pose, gap } in screen pixels;
// `gap` is the space between thumb and finger, and is missing for the mouse.
//
//   One hand    open or close the pinch    zoom in or out
//               pinch a shelf item         hold it; open to drop it on the stage
//               pinch and move             turn the item, or look around on empty space
//               whole hand and move        move the item (pose 'fist'); drop it on the shelf to delete it
//   Both hands  hold one item, pull apart  open it into its parts; push together to close it
//               hold two items, bring them together    join them
import { PinchZoom } from './zoom.js'

const DEAD_ZONE = 8 // pixels of movement before a grab counts as a drag
const APART = 0.15 // opened at least this far, parts are grabbed one at a time
const ZOOM = 0.75
const BRING = 40 // pixels two held items must approach each other before they join
const SPREAD = 0.2 // how far open hands must part before an item starts to open
const PAUSE_MS = 700 // after a two-hand action, time to relax the hands

export class Controller {
  constructor({ project, view, ui, notify = () => {}, overlap = () => Infinity }) {
    Object.assign(this, { project, view, ui, notify, overlap })
    this.selected = []
    this.action = null
    this.waitForRelease = false
    this.hovered = null
    this.zoom = new PinchZoom()
    this.held = new Map() // pointer id -> ids it is holding
    this.spread = null
    this.spreadAfter = 0
  }

  /** True while something on the stage is being worked on, rather than the menus. */
  get working() {
    const { action } = this
    const onStage = action?.drag && (!action.keepsView || (action.moving && !action.overShelf))
    return Boolean(onStage || this.zoom.active || this.spread?.ids?.length)
  }

  select(ids) {
    this.selected = ids
  }

  update(pointers, ms = performance.now()) {
    const grabbing = pointers.filter((p) => p.pose !== 'open')
    this.hovered = pointers.length && !this.action ? this.view.pick(pointers[0].x, pointers[0].y) : null

    if (grabbing.length > 1) this.#useTwo(grabbing[0], grabbing[1])
    else if (grabbing.length && !this.waitForRelease) this.#useOne(grabbing[0])
    else {
      if (this.action?.two && this.action.moving) this.spreadAfter = ms + PAUSE_MS
      this.finish()
      this.held.clear()
      if (!grabbing.length) this.waitForRelease = false
    }

    if (pointers.length === 1) this.#zoomWith(pointers[0], ms)
    else if (pointers.length) this.zoom.block()
    else this.zoom.reset()

    if (pointers.length === 2 && !grabbing.length) this.#openHands(pointers[0], pointers[1], ms)
    else this.spread = null
  }

  finish() {
    const action = this.action
    this.action = null
    action?.end?.()
  }

  /** Save an undo step, but only once the action really changes something. */
  #once() {
    let saved = false
    return () => {
      if (!saved) this.project.checkpoint()
      saved = true
    }
  }

  // ---------- One hand ----------

  #zoomWith(p, ms) {
    if (p.gap === undefined) return
    if (p.pose === 'fist' || this.action?.moving || this.action?.keepsView || this.ui.hit(p.x, p.y)) return this.zoom.block()
    const was = this.zoom.active
    const change = this.zoom.update(p.gap, ms)
    if (!change) return
    if (!was) {
      const aimed = this.#target(p.x, p.y) ?? this.selected
      if (aimed.length) this.view.focus(aimed)
    }
    this.view.zoom(Math.exp(-change * ZOOM))
  }

  #undoGrabZoom() {
    const back = this.zoom.takeBack()
    if (back) this.view.zoom(Math.exp(-back * ZOOM))
  }

  #useOne(p) {
    const key = `${p.pose}:${p.id}`
    if (this.action?.key !== key) {
      this.finish()
      // Keep the same object: its own `end` reads what the drag records on it.
      this.action = Object.assign(this.#beginOne(p), { key })
      if (p.pose === 'fist') this.#undoGrabZoom()
    }
    const { action } = this
    if (!action.drag) return
    if (!action.moving) {
      if (Math.hypot(p.x - action.x, p.y - action.y) < DEAD_ZONE) return
      action.moving = true
      this.#undoGrabZoom()
    }
    action.drag(p.x - action.x, p.y - action.y, p)
    action.x = p.x
    action.y = p.y
  }

  #target(x, y) {
    const id = this.view.pick(x, y)
    if (id === null) return null
    return this.view.explodedBy(id) > APART ? [id] : this.project.groupOf(id)
  }

  #beginOne({ id, x, y, pose, gap }) {
    const { project, view, ui } = this
    const hit = ui.hit(x, y)
    if (pose === 'pinch' && hit?.shelf) return this.#pullOut(id, hit.shelf, x, y)
    if (pose === 'pinch' && hit?.press) {
      hit.press()
      return { keepsView: true }
    }
    if (hit) return { keepsView: true }

    const target = this.#target(x, y)
    if (target) {
      this.select(target)
      this.held.set(id, target)
    }
    if (pose === 'pinch' && !target) {
      const state = { x, y, drag: (dx, dy) => view.orbit(dx, dy) }
      // A click on nothing clears the selection. A hand may only be zooming, so it does not.
      state.end = () => state.moving || gap !== undefined || this.select([])
      return state
    }
    // A fist that just misses still moves what is selected: grabbing should be forgiving.
    const ids = target ?? this.selected
    if (!ids.length) return {}
    const change = this.#once()
    if (pose === 'fist') return this.#carry(ids, x, y, change)
    const state = {
      x, y,
      drag: (dx, dy) => {
        change()
        project.rotate(ids, view.turn(dx, dy))
      },
    }
    state.end = () => state.moving && project.settleRotation(ids)
    return state
  }

  #carry(ids, x, y, change) {
    const { project, view, ui } = this
    const state = {
      x, y,
      drag: (dx, dy, p) => {
        change()
        project.move(ids, view.shift(dx, dy, ids))
        state.overShelf = Boolean(ui.hit(p.x, p.y)?.onShelf)
        ui.showDelete?.(state.overShelf)
      },
    }
    state.end = () => {
      ui.showDelete?.(false)
      if (!state.moving) return
      if (state.overShelf) {
        project.remove(ids)
        this.select([])
        this.notify('Put away. Undo brings it back.')
      } else project.settle(ids)
    }
    return state
  }

  #pullOut(pointer, item, x, y) {
    const { project, view, ui } = this
    project.checkpoint()
    const ids = project.add(item.specs(), view.pointAt(x, y))
    if (!ids.length) {
      this.notify('This project is full (500 parts).')
      return { keepsView: true }
    }
    this.select(ids)
    this.held.set(pointer, ids)
    const state = { x, y, keepsView: true }
    state.drag = (dx, dy, p) => {
      project.move(ids, view.shift(dx, dy, ids))
      state.overShelf = Boolean(ui.hit(p.x, p.y)?.onShelf)
    }
    state.end = () => {
      if (state.moving && !state.overShelf) return project.settle(ids)
      // Let go while still at the shelf: put it in the middle of the stage.
      project.remove(ids)
      this.select(this.placeInMiddle(item.specs()))
    }
    return state
  }

  placeInMiddle(specs) {
    const { project } = this
    const ids = project.add(specs)
    if (!ids.length) return ids
    const others = project.parts.filter((p) => !ids.includes(p.id)).map((p) => p.id)
    const box = project.bounds(ids)
    const shift = box.min.clone().set(0, -box.min.y, 0)
    if (others.length) shift.x = project.bounds(others).max.x + 15 - box.min.x
    project.move(ids, shift)
    return ids
  }

  // ---------- Both hands ----------

  #useTwo(a, b) {
    // Pinch, fist or one of each: any grip works, and changing grip does not interrupt.
    const key = `two:${[a.id, b.id].sort()}`
    if (this.action?.key !== key) {
      this.finish()
      this.#undoGrabZoom()
      this.action = Object.assign(this.#beginTwo(a, b), { key, two: true })
      this.waitForRelease = true // letting go one hand at a time must not start a new grab
    }
    this.action.drag?.(a, b)
  }

  #heldBy(p) {
    const ids = this.held.get(p.id)?.filter((id) => this.project.groupOf(id).length) ?? []
    const id = ids[0] ?? this.view.pick(p.x, p.y)
    return id === null ? null : this.project.groupOf(id)
  }

  /** The one item both hands mean, or an empty list. */
  #shared(a, b) {
    const { project, selected } = this
    const middle = this.view.pick((a.x + b.x) / 2, (a.y + b.y) / 2)
    if (middle !== null) return project.groupOf(middle)
    if (new Set(project.parts.map((p) => p.group)).size === 1) return project.parts.map((p) => p.id)
    return selected.length ? project.groupOf(selected[0]) : []
  }

  #beginTwo(a, b) {
    const { ui } = this
    if (ui.hit(a.x, a.y) || ui.hit(b.x, b.y)) return {}
    const [one, two] = [this.#heldBy(a), this.#heldBy(b)]
    if (one && two && one[0] !== two[0]) return this.#bringTogether(one, two, a, b)
    const ids = one ?? two ?? this.#shared(a, b)
    return ids.length ? this.#pullOpen(ids, a, b) : {}
  }

  #pullOpen(ids, a, b) {
    const { view } = this
    this.select(ids)
    const start = Math.hypot(a.x - b.x, a.y - b.y)
    const from = view.explodedBy(ids[0])
    const state = {}
    state.drag = (p, q) => {
      const pulled = Math.hypot(p.x - q.x, p.y - q.y) - start
      if (!state.moving && Math.abs(pulled) < DEAD_ZONE * 2) return
      if (!state.moving && ids.length < 2) this.notify('This is a single part, so there is nothing inside to open.')
      state.moving = true
      if (ids.length > 1) view.explode(ids, from + pulled / view.pullDistance())
    }
    return state
  }

  #bringTogether(one, two, a, b) {
    const { project, view } = this
    const change = this.#once()
    const items = new Map([[a.id, { ids: one, x: a.x, y: a.y }], [b.id, { ids: two, x: b.x, y: b.y }]])
    let furthest = 0
    view.explode(one, 0)
    view.explode(two, 0)
    this.select([...one, ...two])
    const state = {}
    state.drag = (p, q) => {
      if (state.joined) return
      for (const at of [p, q]) {
        const item = items.get(at.id)
        const [dx, dy] = [at.x - item.x, at.y - item.y]
        if (!item.moving && Math.hypot(dx, dy) < DEAD_ZONE) continue
        change()
        state.moving = item.moving = true
        project.move(item.ids, view.shift(dx, dy, item.ids))
        Object.assign(item, { x: at.x, y: at.y })
      }
      const distance = Math.hypot(p.x - q.x, p.y - q.y)
      furthest = Math.max(furthest, distance)
      if (furthest - distance < BRING || !view.meet(one, two)) return
      state.joined = true
      project.move(two, view.level(one, two)) // side by side on screen may still mean far apart in depth
      const { ids, firm } = project.dock(one, two, this.overlap)
      this.select(ids)
      this.notify(firm ? 'Joined.' : 'Joined, but they barely touch. Overlap them more before printing.')
    }
    state.end = () => {
      if (state.joined || !state.moving) return
      project.settle(one)
      project.settle(two)
    }
    return state
  }

  /** Open hands moving apart, or opening their fingers, also open an item. */
  #openHands(a, b, ms) {
    const { view, ui } = this
    if (ms < this.spreadAfter || a.gap === undefined || b.gap === undefined || ui.hit(a.x, a.y) || ui.hit(b.x, b.y)) {
      this.spread = null
      return
    }
    const fingers = (Math.log(Math.max(0.15, a.gap)) + Math.log(Math.max(0.15, b.gap))) / 2
    const value = Math.hypot(a.x - b.x, a.y - b.y) / view.pullDistance() + fingers / 1.2
    const s = this.spread
    // Only opening counts. Bringing the hands back just gets ready for the next pull.
    if (!s || value < s.start || value < s.peak - 0.15) {
      this.spread = { start: value, peak: value, ids: null }
      return
    }
    s.peak = Math.max(s.peak, value)
    const progress = value - s.start - SPREAD
    if (progress <= 0) return
    if (!s.ids) {
      s.ids = this.#shared(a, b)
      s.from = s.ids.length ? view.explodedBy(s.ids[0]) : 0
      if (s.ids.length > 1) this.select(s.ids)
    }
    if (s.ids.length > 1) view.explode(s.ids, Math.max(view.explodedBy(s.ids[0]), s.from + progress * 1.25))
  }
}
