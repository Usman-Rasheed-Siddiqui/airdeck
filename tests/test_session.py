"""Router, session and drawing, using made-up results. No camera or model needed."""

from types import SimpleNamespace as NS

import numpy as np
import pytest

from airdeck.demo import Session, draw
from airdeck.router import MODES, Router


def result(label="None", gap=0.4, y=0.5, score=0.9):
    """One hand whose pinch ratio is gap / 0.4."""
    points = [NS(x=0.5, y=y) for _ in range(21)]
    points[0] = NS(x=0.5, y=y + 0.4)
    points[8] = NS(x=0.5 + gap, y=y)
    return NS(
        hand_landmarks=[points],
        handedness=[[NS(category_name="Right")]],
        gestures=[[NS(category_name=label, score=score)]],
    )


NO_HAND = NS(hand_landmarks=[], handedness=[], gestures=[])


def play(session, res, start, ms=300):
    for t in range(start, start + ms, 33):
        session.update(res, t, 1.0)


def in_mode(name):
    session = Session()
    session.router.mode = name
    return session


def test_modes_cycle_back_to_the_start():
    router = Router()
    assert [router.next_mode() for _ in MODES] == [*MODES[1:], MODES[0]]


def test_same_gesture_differs_by_mode():
    router = Router()
    assert router.route("Thumb_Up") == "next slide"
    router.next_mode()
    assert router.route("Thumb_Up") == "volume up"


def test_held_gesture_logs_once():
    session = Session()
    play(session, result("Thumb_Up"), 0, 2000)
    assert list(session.log) == ["Thumb_Up -> next slide"]


def test_low_confidence_is_ignored():
    session = Session()
    play(session, result("Thumb_Up", score=0.3), 0)
    assert not session.log


def test_mode_sign_switches_once():
    session = Session()
    play(session, result("ILoveYou"), 0, 2000)
    assert session.router.mode == "Media"


def test_fist_is_not_a_pinch():
    session = in_mode("Mouse")
    play(session, result("Closed_Fist", gap=0.02), 0)
    assert not any("pinch" in line for line in session.log)


def test_losing_the_hand_releases_the_mouse():
    session = in_mode("Mouse")
    play(session, result(gap=0.02), 0)
    session.update(NO_HAND, 400, 1.0)
    assert list(session.log) == ["pinch_end -> mouse button up", "pinch_start -> mouse button down"]


@pytest.mark.parametrize("leave", ["next_mode", "toggle_pause"])
def test_leaving_releases_the_mouse(leave):
    session = in_mode("Mouse")
    play(session, result(gap=0.02), 0)
    getattr(session, leave)(400)
    assert "pinch_end -> mouse button up" in session.log


def test_paused_session_ignores_results():
    session = Session()
    session.toggle_pause(0)
    play(session, result("Thumb_Up"), 10)
    assert list(session.log) == ["paused"]


def test_pinch_and_move_up_grows_the_ring():
    session = in_mode("Animations")
    before = session.radius
    play(session, result(gap=0.02), 0)
    play(session, result(gap=0.02, y=0.4), 300)
    assert session.radius == pytest.approx(before + 0.1)


@pytest.mark.parametrize("mode", MODES)
@pytest.mark.parametrize("label", ["Open_Palm", "Closed_Fist", "Victory", None])
def test_draw_never_changes_the_input_or_crashes(mode, label):
    session = in_mode(mode)
    play(session, result(label) if label else NO_HAND, 0)
    frame = np.full((360, 640, 3), 40, np.uint8)
    image = draw(frame, session, 400)
    assert image.shape == frame.shape and (frame == 40).all() and (image != 40).any()
