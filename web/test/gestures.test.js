import { expect, test } from 'vitest'
import { HandTracker, OneEuro } from '../src/gestures.js'

/** A hand with a palm 0.2 tall. `gap` is the thumb-index distance as a fraction of the palm. */
function marks({ x = 0.5, y = 0.5, gap = 1, curled = false } = {}) {
  const m = Array.from({ length: 21 }, () => ({ x, y }))
  m[0] = { x, y: y + 0.2 }
  for (const [tip, joint] of [[8, 6], [12, 10], [16, 14], [20, 18]]) {
    m[joint] = { x, y: y - 0.1 }
    m[tip] = { x, y: curled ? y + 0.05 : y - 0.2 }
  }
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
