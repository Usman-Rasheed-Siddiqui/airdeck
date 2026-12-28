// One-hand zoom: opening thumb and finger zooms in, closing them zooms out.
const CLOSED = 0.15 // gap as a fraction of the palm
const OPEN = 1.5
const START = 0.2 // how much the gap must change before it counts, so a resting hand does nothing
const SETTLED = 0.05
const REST_MS = 250
const GRAB_MS = 500 // a hand closes this fast to grab; slower is a deliberate zoom

export class PinchZoom {
  constructor() {
    this.reset()
  }

  /** Forget the hand. */
  reset() {
    this.rest = null
    this.active = false
    this.blocked = false
    this.closing = 0
    this.closingFrom = 0
  }

  /** Ignore the fingers until they are still, so letting go of something does not zoom. */
  block() {
    this.blocked = true
    this.active = false
    this.closing = 0
  }

  /** Closing the hand quickly to grab also zooms out. Returns the change that puts that right. */
  takeBack() {
    const back = -this.closing
    this.block()
    return back
  }

  /** Returns how far to zoom: above 0 is in, below 0 is out. */
  update(gap, ms) {
    const now = Math.log(Math.min(OPEN, Math.max(CLOSED, gap)))
    if (this.rest === null) {
      Object.assign(this, { rest: now, last: now, still: now, stillSince: ms })
      return 0
    }
    if (Math.abs(now - this.still) > SETTLED) Object.assign(this, { still: now, stillSince: ms })
    const settled = ms - this.stillSince > REST_MS

    if (this.blocked) {
      if (settled) this.blocked = false
      this.rest = this.last = now
      return 0
    }
    let change = now - this.last
    this.last = now
    if (!this.active) {
      if (Math.abs(now - this.rest) < START) {
        this.rest += 0.05 * (now - this.rest)
        return 0
      }
      change = now - this.rest
      this.active = true
      this.closing = 0
      this.closingFrom = ms
    } else if (settled) {
      this.active = false
      this.rest = now
    }
    if (change > 0.03) Object.assign(this, { closing: 0, closingFrom: ms })
    else {
      this.closing += change
      if (change < -0.03 && ms - this.closingFrom > GRAB_MS) this.closing = 0
    }
    return change
  }
}
