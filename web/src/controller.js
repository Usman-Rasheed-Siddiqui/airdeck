// What hands (or the mouse) do to the project. Pointers are { id, x, y, pose } in screen pixels.
//
//   pinch   on the shelf: pull out an item    on a button: press it
//           on an item: turn it               on empty space: look around
//   fist    move the item; drop it on the shelf to delete it
//   both pinch, pull apart: resize            both fists, pull apart: take to pieces
const DEAD_ZONE = 8 // pixels of movement before a grab counts as a drag
const APART = 0.15 // pulled apart at least this far, parts are grabbed one at a time

export class Controller {
  constructor({ project, view, ui, notify = () => {} }) {
    Object.assign(this, { project, view, ui, notify })
    this.selected = []
    this.action = null
    this.waitForRelease = false
    this.hovered = null
  }

  select(ids) {
    this.selected = ids
  }

  update(pointers) {
    const active = pointers.filter((p) => p.pose !== 'open')
    this.hovered = pointers.length && !this.action ? this.view.pick(pointers[0].x, pointers[0].y) : null
    if (!active.length) {
      this.finish()
      this.waitForRelease = false
      return
    }
    const [a, b] = active
    const kind = b ? (a.pose === b.pose ? `two-${a.pose}` : 'mixed') : a.pose
    if (kind === 'mixed') return
    if (!b && this.waitForRelease) return
    const key = `${kind}:${active.map((p) => p.id).sort()}`
    if (this.action?.key !== key) {
      this.finish()
      // Keep the same object: its own `end` reads what the drag records on it.
      this.action = Object.assign(b ? this.#beginTwo(kind, a, b) : this.#beginOne(a), { key })
      if (b) this.waitForRelease = true // letting go one hand at a time must not start a new grab
    }
    if (b) this.action.drag?.(Math.hypot(a.x - b.x, a.y - b.y))
    else this.#dragOne(a)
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

  #dragOne(p) {
    const { action } = this
    if (!action.drag) return
    if (!action.moving) {
      if (Math.hypot(p.x - action.x, p.y - action.y) < DEAD_ZONE) return
      action.moving = true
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

  #beginOne({ x, y, pose }) {
    const { project, view, ui } = this
    const hit = ui.hit(x, y)
    if (pose === 'pinch' && hit?.shelf) return this.#pullOut(hit.shelf, x, y)
    if (pose === 'pinch' && hit?.press) {
      hit.press()
      return {}
    }
    if (hit) return {}

    const target = this.#target(x, y)
    if (target) this.select(target)
    if (pose === 'pinch' && !target) {
      const state = { x, y, drag: (dx, dy) => view.orbit(dx, dy) }
      state.end = () => state.moving || this.select([]) // a pinch without a drag clears the selection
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

  #pullOut(item, x, y) {
    const { project, view } = this
    project.checkpoint()
    const ids = project.add(item.specs(), view.pointAt(x, y))
    if (!ids.length) {
      this.notify('This project is full (500 parts).')
      return {}
    }
    this.select(ids)
    const state = this.#carry(ids, x, y, () => {})
    const settle = state.end
    state.end = () => {
      if (state.moving && !state.overShelf) return settle()
      // Only tapped: place it in the middle, clear of anything already there.
      this.ui.showDelete?.(false)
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

  #beginTwo(kind, a, b) {
    const { project, view } = this
    let ids = this.selected
    if (!ids.length) ids = this.#target((a.x + b.x) / 2, (a.y + b.y) / 2) ?? []
    if (!ids.length && project.parts.length) {
      const all = project.groupOf(project.parts[0].id)
      if (all.length === project.parts.length) ids = all // only one thing it could mean
    }
    if (!ids.length) return {}
    const start = Math.max(40, Math.hypot(a.x - b.x, a.y - b.y))

    if (kind === 'two-pinch') {
      this.select(ids)
      const change = this.#once()
      let last = start
      return {
        drag: (gap) => {
          if (Math.abs(gap - last) < 1) return
          change()
          if (project.scale(ids, Math.max(1, gap) / last)) last = Math.max(1, gap)
        },
      }
    }
    const group = project.groupOf(ids[0])
    if (group.length < 2) {
      this.notify('This is a single part, so there is nothing to take apart.')
      return {}
    }
    this.select(group)
    const from = view.explodedBy(group[0])
    return { drag: (gap) => view.explode(group, from + (gap - start) / view.pullDistance()) }
  }
}
