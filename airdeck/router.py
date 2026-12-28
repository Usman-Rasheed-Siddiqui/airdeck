"""Decide what each gesture event means in the active mode. Knows nothing about cameras."""

MODE_SWITCH = "ILoveYou"

ACTIONS = {
    "Slides": {"Thumb_Up": "next slide", "Thumb_Down": "previous slide"},
    "Media": {
        "Closed_Fist": "play / pause",
        "Thumb_Up": "volume up",
        "Thumb_Down": "volume down",
    },
    "Mouse": {"pinch_start": "mouse button down", "pinch_end": "mouse button up"},
    "Animations": {
        "Open_Palm": "pulse",
        "Closed_Fist": "collapse",
        "Victory": "sparks",
        "pinch_start": "grab ring",
        "pinch_end": "release ring",
    },
}
MODES = tuple(ACTIONS)


class Router:
    def __init__(self):
        self.mode = MODES[0]

    def next_mode(self):
        self.mode = MODES[(MODES.index(self.mode) + 1) % len(MODES)]
        return self.mode

    def route(self, event):
        """Return the action for an event in the active mode, or None."""
        return ACTIONS[self.mode].get(event)
