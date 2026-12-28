// Turn noisy hand landmarks into steady pointers: { id, x, y, pose, gap }. No camera code here.
const WRIST = 0
const THUMB_TIP = 4
const INDEX_TIP = 8
const MIDDLE_KNUCKLE = 9
const FINGERS = [[8, 6], [12, 10], [16, 14], [20, 18]] // [tip, middle joint]

const PINCH_START = 0.25
const PINCH_END = 0.4
const LET_GO = 0.55 // opened this wide, a pinch ends at once instead of waiting a frame
const BUNCHED = 0.5 // every fingertip this close to the thumb is a whole-hand grab
const UNBUNCHED = 0.8
const CLOSING_MS = 300 // a closing hand often looks like a pinch first; this long it may still become a grab
const LOST_MS = 200 // keep a hand this long after it vanishes, so a blink drops nothing
const SAME_HAND = 0.3 // furthest a hand moves between frames, as a fraction of the picture
const REACH = 0.7 // this much of the picture covers the whole screen

/** Smooths slow movement strongly and fast movement barely, so aiming is steady without lag. */
export class OneEuro {
  constructor(minCutoff = 1.2, beta = 6) {
    Object.assign(this, { minCutoff, beta, value: null, speed: 0, time: 0 })
  }

  update(value, ms) {
    if (this.value === null) {
      this.value = value
      this.time = ms
      return value
    }
    const dt = Math.max(1, ms - this.time) / 1000
    this.time = ms
    const blend = (cutoff) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt))
    this.speed += blend(1) * ((value - this.value) / dt - this.speed)
    this.value += blend(this.minCutoff + this.beta * Math.abs(this.speed)) * (value - this.value)
    return this.value
  }
}

class Hand {
  constructor(id) {
    this.id = id
    this.pose = 'open'
    this.pending = null
    this.pinch = null
    this.since = -Infinity
    this.fx = new OneEuro()
    this.fy = new OneEuro()
  }

  update(marks, fistLabel, aspect, ms) {
    this.seen = ms
    this.raw = centre(marks)
    this.x = this.fx.update(this.raw.x, ms)
    this.y = this.fy.update(this.raw.y, ms)

    const between = (a, b) => Math.hypot((marks[a].x - marks[b].x) * aspect, marks[a].y - marks[b].y)
    const palm = between(WRIST, MIDDLE_KNUCKLE)
    if (palm < 1e-6) return
    const ratio = between(THUMB_TIP, INDEX_TIP) / palm
    this.pinch = this.pinch === null ? ratio : this.pinch + 0.6 * (ratio - this.pinch)
    const curled = FINGERS.every(([tip, joint]) => between(WRIST, tip) < between(WRIST, joint))
    const furthest = Math.max(...FINGERS.map(([tip]) => between(THUMB_TIP, tip))) / palm
    const bunched = furthest < (this.pose === 'fist' ? UNBUNCHED : BUNCHED)
    const fist = fistLabel || curled || bunched

    // A pose holds until it ends by its own rule. A fist also closes the thumb onto the
    // index finger, so it is checked before a pinch. 'fist' covers any whole-hand grab.
    let next = 'open'
    const closing = fist && ms - this.since < CLOSING_MS
    if (this.pose === 'pinch' && this.pinch < PINCH_END && !closing) next = 'pinch'
    else if (fist) next = 'fist'
    else if (this.pinch < PINCH_START) next = 'pinch'

    // Change only when two frames in a row agree.
    const letGo = this.pose === 'pinch' && next === 'open' && ratio > LET_GO
    if (next !== this.pose && (next === this.pending || letGo)) {
      this.pose = next
      this.since = ms
    }
    this.pending = next
  }
}

/** The knuckles barely move while the fingers pinch or close, so aim does not jump. */
const centre = (m) => ({ x: (m[5].x + m[9].x) / 2, y: (m[5].y + m[9].y) / 2 })

export class HandTracker {
  constructor() {
    this.hands = []
    this.nextId = 1
  }

  /** `result` is MediaPipe's; returns pointers with x and y from 0 to 1, mirrored like a mirror. */
  update(result, aspect, ms) {
    const waiting = [...this.hands]
    result.landmarks.forEach((marks, i) => {
      const at = centre(marks)
      const distance = (h) => Math.hypot(h.raw.x - at.x, h.raw.y - at.y)
      const nearest = waiting.sort((a, b) => distance(a) - distance(b))[0]
      let hand
      if (nearest && distance(nearest) < SAME_HAND) hand = waiting.shift()
      else {
        hand = new Hand(this.nextId++)
        this.hands.push(hand)
      }
      const top = result.gestures[i]?.[0]
      hand.update(marks, top?.categoryName === 'Closed_Fist' && top.score >= 0.5, aspect, ms)
    })
    this.hands = this.hands.filter((h) => ms - h.seen <= LOST_MS)
    const spread = (v) => Math.min(1, Math.max(0, (v - 0.5) / REACH + 0.5))
    return this.hands.map((h) => ({ id: h.id, x: spread(1 - h.x), y: spread(h.y), pose: h.pose, gap: h.pinch ?? 1 }))
  }
}
