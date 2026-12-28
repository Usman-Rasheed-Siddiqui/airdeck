// When the menus step aside: hidden while hands work on the stage, back when the hands leave.
const AWAY_MS = 800
const EDGE = 0.015 // a hand held at the left or right edge calls the menus back
const EDGE_MS = 400

export class Menus {
  constructor() {
    Object.assign(this, { hidden: false, called: false, wasWorking: false, seen: -Infinity, edgeSince: null })
  }

  /** `pointers` have x from 0 to 1. Returns whether the menus should be out of sight. */
  update(pointers, working, ms) {
    if (!pointers.length) {
      if (ms - this.seen > AWAY_MS) this.hidden = false
      this.edgeSince = null
      this.wasWorking = false
      return this.hidden
    }
    this.seen = ms
    // Once called back they stay until the next piece of work starts.
    if (working && !this.wasWorking) this.called = false
    this.wasWorking = working
    if (pointers.some((p) => p.x < EDGE || p.x > 1 - EDGE)) {
      this.edgeSince ??= ms
      if (ms - this.edgeSince > EDGE_MS) this.called = true
    } else this.edgeSince = null

    if (this.called) this.hidden = false
    else if (working) this.hidden = true
    return this.hidden
  }
}
