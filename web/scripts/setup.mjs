// Copy the hand-tracking runtime and model into public/, so the page needs no internet.
import { cpSync, existsSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const path = (p) => fileURLToPath(new URL(p, import.meta.url))
const model = path('../../models/gesture_recognizer.task')
if (!existsSync(model)) {
  console.error('Missing models/gesture_recognizer.task. The README has the download command.')
  process.exit(1)
}
mkdirSync(path('../public/mediapipe'), { recursive: true })
cpSync(path('../node_modules/@mediapipe/tasks-vision/wasm'), path('../public/mediapipe/wasm'), { recursive: true })
cpSync(model, path('../public/mediapipe/gesture_recognizer.task'))
