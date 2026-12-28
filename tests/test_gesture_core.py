from types import SimpleNamespace

import pytest

from airdeck.gesture_core import GestureGate, PinchDetector, pinch_ratio


def hand(scale=1.0, gap=0.1, aspect=1.0):
    """Landmarks with a palm of 0.4 and a horizontal thumb-index gap, in frame heights."""
    points = [SimpleNamespace(x=0.5, y=0.5) for _ in range(21)]
    points[9] = SimpleNamespace(x=0.5, y=0.5 - 0.4 * scale)
    points[8] = SimpleNamespace(x=0.5 + gap * scale / aspect, y=0.5)
    return points


def fired(gate, frames):
    return [e for label, t in frames if (e := gate.update(label, t))]


def test_ratio_ignores_camera_distance_and_frame_shape():
    assert pinch_ratio(hand(), 1.0) == pytest.approx(0.25)
    assert pinch_ratio(hand(scale=0.3), 1.0) == pytest.approx(0.25)
    assert pinch_ratio(hand(aspect=16 / 9), 16 / 9) == pytest.approx(0.25)


def test_ratio_handles_collapsed_palm():
    assert pinch_ratio(hand(scale=0), 1.0) is None


def test_gate_fires_once_while_held():
    assert fired(GestureGate(), [("Thumb_Up", t) for t in range(0, 2000, 33)]) == ["Thumb_Up"]


def test_gate_ignores_brief_gesture():
    assert fired(GestureGate(), [("Victory", 0), ("Victory", 100), (None, 133), (None, 500)]) == []


def test_gate_does_not_refire_on_flicker():
    frames = [("Thumb_Up", 0), ("Thumb_Up", 200), ("None", 233), ("Thumb_Up", 266), ("Thumb_Up", 600)]
    assert fired(GestureGate(), frames) == ["Thumb_Up"]


def test_gate_fires_again_after_release():
    frames = [("Thumb_Up", 0), ("Thumb_Up", 200), (None, 233), (None, 433), ("Thumb_Up", 466), ("Thumb_Up", 666)]
    assert fired(GestureGate(), frames) == ["Thumb_Up", "Thumb_Up"]


def test_open_hand_is_not_a_pinch_on_first_frame():
    assert PinchDetector().update(0.5) is None


def test_pinch_lifecycle_and_hysteresis():
    pinch = PinchDetector(smoothing=1)
    assert [pinch.update(r) for r in (0.5, 0.2, 0.3, 0.39, 0.41, 0.3)] == [
        None, "start", "hold", "hold", "end", None,
    ]


def test_losing_the_hand_ends_the_pinch_once():
    pinch = PinchDetector()
    assert [pinch.update(r) for r in (0.1, None, None)] == ["start", "end", None]


def test_bad_thresholds_are_rejected():
    with pytest.raises(ValueError):
        PinchDetector(start=0.4, release=0.3)
