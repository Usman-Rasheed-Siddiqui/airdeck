import { beforeEach, expect, test } from 'vitest'
import { Menus } from '../src/menus.js'

let menus, ms
const play = (x, working, time) => {
  for (const end = ms + time; ms < end; ms += 33) menus.update(x === null ? [] : [{ x }], working, ms)
  return menus.hidden
}
beforeEach(() => {
  menus = new Menus()
  ms = 0
})

test('they stay while a hand only looks around, and leave when it starts working', () => {
  expect(play(0.5, false, 2000)).toBe(false)
  expect(play(0.5, true, 100)).toBe(true)
})

test('they stay away between grabs and return once the hands are gone', () => {
  play(0.5, true, 100)
  expect(play(0.5, false, 3000)).toBe(true)
  expect(play(null, false, 500)).toBe(true) // a short dropout is not leaving
  expect(play(null, false, 600)).toBe(false)
})

test('holding a hand at the side brings them back until the next grab', () => {
  play(0.5, true, 100)
  expect(play(0, true, 300)).toBe(true)
  expect(play(0, true, 300)).toBe(false)
  expect(play(0.1, true, 1000)).toBe(false) // still carrying: the shelf must stay to drop on
  play(0.5, false, 100)
  expect(play(0.5, true, 100)).toBe(true)
})
