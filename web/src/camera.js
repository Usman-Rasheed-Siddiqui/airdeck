// Webcam in, hand pointers out. The picture is never shown, stored or sent anywhere.
import { FilesetResolver, GestureRecognizer } from '@mediapipe/tasks-vision'
import { HandTracker } from './gestures.js'

let recognizer

export async function loadRecognizer() {
  if (recognizer) return recognizer
  const files = await FilesetResolver.forVisionTasks('/mediapipe/wasm')
  const options = (delegate) => ({
    baseOptions: { modelAssetPath: '/mediapipe/gesture_recognizer.task', delegate },
    runningMode: 'VIDEO',
    numHands: 2,
  })
  try {
    recognizer = await GestureRecognizer.createFromOptions(files, options('GPU'))
  } catch {
    recognizer = await GestureRecognizer.createFromOptions(files, options('CPU'))
  }
  return recognizer
}

export class HandCamera {
  constructor() {
    this.video = document.createElement('video')
    this.video.muted = true
    this.video.playsInline = true
    this.lastFrame = -1
  }

  get on() {
    return Boolean(this.stream?.active)
  }

  async start() {
    if (!navigator.mediaDevices) throw new Error('open the page at http://localhost:5173 in Chrome or Edge.')
    const ask = (video) => navigator.mediaDevices.getUserMedia({ video, audio: false })
    const stream = await ask({ width: 640, height: 480, frameRate: { ideal: 60 }, facingMode: 'user' }).catch((error) => {
      if (error.name === 'NotAllowedError') throw error
      return ask(true) // some cameras refuse the details; take whatever they offer
    })
    try {
      this.video.srcObject = stream
      await this.video.play()
      await loadRecognizer()
    } catch (error) {
      for (const track of stream.getTracks()) track.stop()
      throw error
    }
    this.tracker = new HandTracker()
    this.stream = stream
  }

  stop() {
    for (const track of this.stream?.getTracks() ?? []) track.stop()
    this.stream = null
    this.video.srcObject = null
  }

  /** Pointers for a new video frame, or null if there is nothing new. */
  read(ms) {
    const { video } = this
    if (!this.on || video.readyState < 2 || video.currentTime === this.lastFrame) return null
    this.lastFrame = video.currentTime
    return this.tracker.update(recognizer.recognizeForVideo(video, ms), video.videoWidth / video.videoHeight, ms)
  }
}

export function explainCameraError(error) {
  const known = {
    NotAllowedError: 'Camera access is blocked. Allow it from the icon in the address bar, then try again.',
    NotFoundError: 'This browser sees no camera. Open the page in Chrome or Edge, and check the camera switch or key on your laptop.',
    NotReadableError: 'The camera is busy. Close other apps that use it, then try again.',
  }
  return known[error.name] ?? `Hand tracking could not start: ${error.message}`
}
