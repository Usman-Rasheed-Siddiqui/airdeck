"""Watch-only webcam demo: shows what AirDeck recognises. It never controls the computer."""

import argparse
import math
import queue
import sys
import time
from collections import deque
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np

from airdeck.gesture_core import GestureGate, PinchDetector, pinch_ratio
from airdeck.router import MODE_SWITCH, Router

MODEL = Path(__file__).resolve().parent.parent / "models" / "gesture_recognizer.task"
WINDOW = "AirDeck demo"
MIN_SCORE = 0.5
EFFECT_MS = 900
PALM_CENTRE = 9  # middle-finger knuckle

BONES = [
    (0, 1), (1, 2), (2, 3), (3, 4), (0, 5), (5, 6), (6, 7), (7, 8), (5, 9), (9, 10),
    (10, 11), (11, 12), (9, 13), (13, 14), (14, 15), (15, 16), (13, 17), (0, 17),
    (17, 18), (18, 19), (19, 20),
]  # fmt: skip

CYAN, WHITE, GREY, GREEN = (255, 220, 60), (255, 255, 255), (170, 170, 170), (120, 255, 120)


class Session:
    """Turns recogniser results into logged events, and holds what the screen shows."""

    def __init__(self):
        self.router = Router()
        self.gate = GestureGate()
        self.pinch = PinchDetector()
        self.log = deque(maxlen=6)
        self.paused = False
        self.radius = 0.16  # ring size as a fraction of frame height
        self.effect = None  # (name, start time in ms)
        self._grab = None  # (hand y, ring radius) when the pinch began
        self._clear_hand()

    def _clear_hand(self):
        self.landmarks, self.label, self.score = None, None, 0.0
        self.handedness, self.ratio = None, None

    def update(self, result, t_ms, aspect):
        if self.paused:
            return
        self._clear_hand()
        if result.hand_landmarks:
            self.landmarks = result.hand_landmarks[0]
            self.handedness = result.handedness[0][0].category_name
            top = result.gestures[0][0]
            self.label, self.score = top.category_name, top.score
            self.ratio = pinch_ratio(self.landmarks, aspect)

        # A fist also brings thumb and index together, so it must not count as a pinch.
        fist = self.label == "Closed_Fist" and self.score >= MIN_SCORE
        change = self.pinch.update(None if fist else self.ratio)
        if change == "start":
            self._grab = (self.landmarks[PALM_CENTRE].y, self.radius)
            self._emit("pinch_start", t_ms)
        elif change == "hold" and self.router.mode == "Animations":
            start_y, start_radius = self._grab
            moved_up = start_y - self.landmarks[PALM_CENTRE].y
            self.radius = min(0.4, max(0.05, start_radius + moved_up))
        elif change == "end":
            self._emit("pinch_end", t_ms)

        fired = self.gate.update(self.label if self.score >= MIN_SCORE else None, t_ms)
        if fired == MODE_SWITCH:
            self.next_mode(t_ms)
        elif fired:
            self._emit(fired, t_ms)

    def _emit(self, event, t_ms):
        action = self.router.route(event)
        self.log.appendleft(f"{event} -> {action or 'nothing in this mode'}")
        if action in ("pulse", "collapse", "sparks"):
            self.effect = (action, t_ms)

    def _release_pinch(self, t_ms):
        if self.pinch.update(None) == "end":
            self._emit("pinch_end", t_ms)

    def next_mode(self, t_ms):
        self._release_pinch(t_ms)  # let go in the old mode before leaving it
        self.log.appendleft(f"mode -> {self.router.next_mode()}")

    def toggle_pause(self, t_ms):
        self._release_pinch(t_ms)
        self.gate = GestureGate()
        self._clear_hand()
        self.paused = not self.paused
        self.log.appendleft("paused" if self.paused else "resumed")


def _text(img, text, x, y, colour=WHITE, size=0.6):
    # Outline with offset copies: OpenCV 5 spaces thicker text wider, so it would not line up.
    for dx, dy in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
        cv2.putText(img, text, (x + dx, y + dy), cv2.FONT_HERSHEY_SIMPLEX, size, (0, 0, 0), 1, cv2.LINE_AA)
    cv2.putText(img, text, (x, y), cv2.FONT_HERSHEY_SIMPLEX, size, colour, 1, cv2.LINE_AA)


def _draw_ring(img, session, centre, t_ms):
    """Draw at half size, blur for the glow, then add it to the frame."""
    h, w = img.shape[:2]
    layer = np.zeros((h // 2, w // 2, 3), np.uint8)
    c = (centre[0] // 2, centre[1] // 2)
    radius = session.radius * h / 2
    name, progress = None, 1.0
    if session.effect:
        name, started = session.effect
        progress = (t_ms - started) / EFFECT_MS
        if progress >= 1:
            session.effect = name = None
    if name == "collapse":
        radius *= 1 - 0.8 * math.sin(math.pi * progress)
    r = max(4, int(radius))
    spin = t_ms * 0.08 % 360
    cv2.circle(layer, c, r, CYAN, 1, cv2.LINE_AA)
    for i in range(3):
        cv2.ellipse(layer, c, (int(r * 1.18),) * 2, spin, i * 120, i * 120 + 70, CYAN, 2, cv2.LINE_AA)
        cv2.ellipse(layer, c, (int(r * 0.8),) * 2, -1.6 * spin, i * 120, i * 120 + 40, CYAN, 1, cv2.LINE_AA)
    fade = tuple(v * (1 - progress) for v in CYAN)
    if name == "pulse":
        cv2.circle(layer, c, int(r * (1 + 2 * progress)), fade, 3, cv2.LINE_AA)
    if name == "sparks":
        for i in range(16):
            angle = math.tau * i / 16 + progress
            inner, outer = r * (1.2 + 1.3 * progress), r * (1.4 + 1.8 * progress)
            ends = [(int(c[0] + d * math.cos(angle)), int(c[1] + d * math.sin(angle))) for d in (inner, outer)]
            cv2.line(layer, *ends, fade, 2, cv2.LINE_AA)
    layer = cv2.add(layer, cv2.GaussianBlur(layer, (0, 0), 5))
    cv2.add(img, cv2.resize(layer, (w, h)), img)


def draw(frame, session, t_ms, fps=0.0, delay_ms=0.0):
    """Return the mirrored frame with everything drawn on it."""
    img = cv2.flip(frame, 1)
    h, w = img.shape[:2]
    if session.landmarks:
        points = [(int((1 - p.x) * w), int(p.y * h)) for p in session.landmarks]
        if session.router.mode == "Animations":
            _draw_ring(img, session, points[PALM_CENTRE], t_ms)
        for a, b in BONES:
            cv2.line(img, points[a], points[b], GREEN if session.pinch.pinching else GREY, 2, cv2.LINE_AA)
        for p in points:
            cv2.circle(img, p, 4, CYAN, -1, cv2.LINE_AA)

    _text(img, f"Mode: {session.router.mode}", 16, 34, CYAN, 0.9)
    if session.paused:
        _text(img, "PAUSED - press Space", 16, 66)
    elif session.landmarks:
        _text(img, f"{session.handedness} hand: {session.label} ({session.score:.0%})", 16, 66)
        if session.ratio is not None:
            state = "PINCHING" if session.pinch.pinching else "open"
            _text(img, f"Pinch: {session.ratio:.2f} {state}", 16, 92)
    else:
        _text(img, "No hand visible", 16, 66)
    stats = f"{fps:.0f} fps, {delay_ms:.0f} ms delay"
    width = cv2.getTextSize(stats, cv2.FONT_HERSHEY_SIMPLEX, 0.6, 1)[0][0]
    _text(img, stats, w - width - 16, 34)
    for i, line in enumerate(session.log):
        _text(img, line, 16, h - 48 - i * 24, WHITE if i == 0 else GREY, 0.55)
    _text(img, "Watch only | Esc quit | M mode | Space pause", 16, h - 14, GREY, 0.5)
    return img


def open_camera(index):
    cap = cv2.VideoCapture(index, cv2.CAP_DSHOW if sys.platform == "win32" else cv2.CAP_ANY)
    cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*"MJPG"))
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
    cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
    return cap


def now_ms():
    return time.monotonic_ns() // 1_000_000


def run(cap):
    results = queue.Queue(maxsize=1)

    def on_result(result, _image, timestamp_ms):
        # Runs on a MediaPipe thread: keep only the newest result and return.
        try:
            results.get_nowait()
        except queue.Empty:
            pass
        results.put_nowait((result, timestamp_ms))

    vision = mp.tasks.vision
    options = vision.GestureRecognizerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=str(MODEL)),
        running_mode=vision.RunningMode.LIVE_STREAM,
        num_hands=1,
        result_callback=on_result,
    )
    session = Session()
    last_ts, fps, delay, previous = -1, 0.0, 0.0, time.perf_counter()
    with vision.GestureRecognizer.create_from_options(options) as recognizer:
        while True:
            ok, frame = cap.read()
            if not ok:
                print("The camera stopped sending frames.", file=sys.stderr)
                return 1
            ts = last_ts = max(last_ts + 1, now_ms())
            if not session.paused:
                rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                recognizer.recognize_async(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), ts)
            try:
                result, result_ts = results.get_nowait()
            except queue.Empty:
                pass
            else:
                delay += 0.1 * (now_ms() - result_ts - delay)
                session.update(result, result_ts, frame.shape[1] / frame.shape[0])

            current = time.perf_counter()
            fps += 0.1 * (1 / max(current - previous, 1e-6) - fps)
            previous = current
            cv2.imshow(WINDOW, draw(frame, session, ts, fps, delay))
            key = cv2.waitKey(1) & 0xFF
            if key == 27 or cv2.getWindowProperty(WINDOW, cv2.WND_PROP_VISIBLE) < 1:
                return 0
            if key in (ord("m"), ord("M")):
                session.next_mode(ts)
            elif key == ord(" "):
                session.toggle_pause(ts)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--camera", type=int, default=0, help="camera number (default 0)")
    args = parser.parse_args()
    if not MODEL.is_file():
        print(f"Model not found: {MODEL}\nSee the README for the download command.", file=sys.stderr)
        return 1
    cap = open_camera(args.camera)
    try:
        if not cap.isOpened():
            print(f"Could not open camera {args.camera}. Is another app using it?", file=sys.stderr)
            return 1
        return run(cap)
    finally:
        cap.release()
        cv2.destroyAllWindows()


if __name__ == "__main__":
    sys.exit(main())
