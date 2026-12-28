"""Turn noisy per-frame hand results into stable events. No camera or MediaPipe needed."""

from math import hypot

WRIST, THUMB_TIP, INDEX_TIP, MIDDLE_MCP = 0, 4, 8, 9


def pinch_ratio(landmarks, aspect):
    """Thumb-index gap divided by palm size; independent of distance to the camera.

    `aspect` is frame width / height. Landmark x and y are normalised separately,
    so x must be scaled before the two can be combined into a distance.
    """

    def distance(a, b):
        p, q = landmarks[a], landmarks[b]
        return hypot((p.x - q.x) * aspect, p.y - q.y)

    palm = distance(WRIST, MIDDLE_MCP)
    return distance(THUMB_TIP, INDEX_TIP) / palm if palm > 1e-6 else None


class GestureGate:
    """Fire a label once after it has held; re-arm once it has been gone as long."""

    def __init__(self, hold_ms=200):
        self.hold_ms = hold_ms
        self._active = None
        self._candidate = None
        self._since = None

    def update(self, label, t_ms):
        """Return the label on the frame it becomes active, otherwise None."""
        if label == "None":  # MediaPipe's name for "hand seen, no gesture"
            label = None
        if self._since is None or label != self._candidate:
            self._candidate, self._since = label, t_ms
        if self._candidate != self._active and t_ms - self._since >= self.hold_ms:
            self._active = self._candidate
            return self._active
        return None


class PinchDetector:
    """Pinch with separate start and release thresholds, so it cannot chatter."""

    def __init__(self, start=0.25, release=0.40, smoothing=0.5):
        if not 0 < start < release:
            raise ValueError("need 0 < start < release")
        if not 0 < smoothing <= 1:
            raise ValueError("need 0 < smoothing <= 1")
        self.start, self.release, self.smoothing = start, release, smoothing
        self.pinching = False
        self._value = None

    def update(self, ratio):
        """Take a pinch_ratio, or None for no hand. Return start, hold, end or None."""
        if ratio is None:
            self._value = None
            was_pinching, self.pinching = self.pinching, False
            return "end" if was_pinching else None

        if self._value is None:  # seed with the first value; seeding at 0 fakes a pinch
            self._value = ratio
        else:
            self._value += self.smoothing * (ratio - self._value)

        if self.pinching:
            if self._value > self.release:
                self.pinching = False
                return "end"
            return "hold"
        if self._value < self.start:
            self.pinching = True
            return "start"
        return None
