import { expect, test } from 'vitest'
import { HandTracker, OneEuro } from '../src/gestures.js'

/** A hand with a palm 0.2 tall. `gap` is the thumb-index distance as a fraction of the palm. */
function marks({ x = 0.5, y = 0.5, gap = 1, curled = false } = {}) {
  const m = Array.from({ length: 21 }, () => ({ x, y }))
  m[0] = { x, y: y + 0.2 }
  // The fingers fan out, as they do on a real hand, so only a deliberate grab brings every tip together.
  ;[[8, 6], [12, 10], [16, 14], [20, 18]].forEach(([tip, joint], i) => {
    m[joint] = { x: x - i * 0.05, y: y - 0.1 }
    m[tip] = { x: x - i * 0.05, y: curled ? y + 0.05 : y - 0.2 }
  })
  m[4] = { x: m[8].x + gap * 0.2, y: m[8].y }
  return m
}
const see = (...hands) => ({ landmarks: hands, gestures: hands.map(() => [{ categoryName: 'None', score: 1 }]) })

function play(tracker, result, start, frames = 6) {
  let out
  for (let i = 0; i < frames; i++) out = tracker.update(result, 1, start + i * 33)
  return out
}

test('recognises open, pinch and fist', () => {
  for (const [options, pose] of [[{}, 'open'], [{ gap: 0.1 }, 'pinch'], [{ gap: 0.1, curled: true }, 'fist']]) {
    expect(play(new HandTracker(), see(marks(options)), 0)[0].pose).toBe(pose)
  }
})

test('one odd frame does not change the pose', () => {
  const tracker = new HandTracker()
  play(tracker, see(marks()), 0)
  expect(tracker.update(see(marks({ curled: true })), 1, 200)[0].pose).toBe('open')
  expect(tracker.update(see(marks()), 1, 233)[0].pose).toBe('open')
})

test('a pinch survives a slightly loose grip', () => {
  const tracker = new HandTracker()
  play(tracker, see(marks({ gap: 0.1 })), 0)
  expect(play(tracker, see(marks({ gap: 0.33 })), 200)[0].pose).toBe('pinch')
  expect(play(tracker, see(marks({ gap: 0.6 })), 400)[0].pose).toBe('open')
})

test('opening wide lets go in a single frame', () => {
  const tracker = new HandTracker()
  play(tracker, see(marks({ gap: 0.1 })), 0)
  expect(tracker.update(see(marks({ gap: 1 })), 1, 200)[0].pose).toBe('open')
})

test('movement is mirrored', () => {
  expect(play(new HandTracker(), see(marks({ x: 0.3 })), 0)[0].x).toBeGreaterThan(0.6)
})

test('two hands keep their identity when listed in a different order', () => {
  const tracker = new HandTracker()
  const [left, right] = [marks({ x: 0.2 }), marks({ x: 0.8 })]
  const before = tracker.update(see(left, right), 1, 0)
  const after = tracker.update(see(right, left), 1, 33)
  expect(after.map((h) => [h.id, h.x])).toEqual(before.map((h) => [h.id, h.x]))
})

test('a hand is kept through a blink, then dropped', () => {
  const tracker = new HandTracker()
  play(tracker, see(marks({ gap: 0.1 })), 0)
  expect(tracker.update(see(), 1, 300)).toHaveLength(1)
  expect(tracker.update(see(), 1, 500)).toHaveLength(0)
})

test('smoothing settles on the true position', () => {
  const filter = new OneEuro()
  filter.update(0, 0)
  let value
  for (let t = 33; t < 2000; t += 33) value = filter.update(1, t)
  expect(value).toBeCloseTo(1, 2)
})

/** All five fingertips together, fingers not curled into the palm: how people pick up an object. */
function grab() {
  const m = marks()
  ;[4, 8, 12, 16, 20].forEach((tip, i) => (m[tip] = { x: 0.5 + i * 0.012, y: 0.34 }))
  return m
}

test('all fingers together is a whole-hand grab, held until they clearly open', () => {
  const tracker = new HandTracker()
  expect(play(tracker, see(grab()), 0)[0].pose).toBe('fist')
  const loose = grab()
  loose[20] = { x: 0.63, y: 0.34 }
  expect(play(tracker, see(loose), 200)[0].pose).toBe('fist')
  expect(play(tracker, see(marks()), 400)[0].pose).toBe('open')
})

test('a grab that starts with thumb and finger still becomes a grab', () => {
  const tracker = new HandTracker()
  play(tracker, see(marks()), 0)
  expect(play(tracker, see(marks({ gap: 0.1 })), 200, 4)[0].pose).toBe('pinch')
  expect(play(tracker, see(grab()), 332)[0].pose).toBe('fist')
})

test('curling the other fingers during a long pinch does not turn it into a grab', () => {
  const tracker = new HandTracker()
  play(tracker, see(marks({ gap: 0.1 })), 0, 20)
  expect(play(tracker, see(marks({ gap: 0.1, curled: true })), 660)[0].pose).toBe('pinch')
})
