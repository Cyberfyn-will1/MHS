"""Deterministic tutor milestone progression rules."""

from mhs.api.tutor_api import milestone_progression


def test_lesson_start_is_the_only_initial_milestone():
    result = milestone_progression("lesson_started", ())
    assert result == {"phase": "foundation", "required": None, "allowed": True}
    assert milestone_progression("concept_understood", ())["allowed"] is False
    assert milestone_progression("practice_completed", ())["allowed"] is False
    assert milestone_progression("mastery_checked", ())["allowed"] is False


def test_progression_requires_each_previous_learning_step():
    assert milestone_progression("concept_understood", {"lesson_started"})["allowed"]
    assert milestone_progression("practice_completed", {"lesson_started"})["allowed"] is False
    assert milestone_progression(
        "practice_completed", {"lesson_started", "concept_understood"}
    )["allowed"]
    assert milestone_progression(
        "mastery_checked", {"lesson_started", "concept_understood"}
    )["allowed"] is False
    assert milestone_progression(
        "mastery_checked",
        {"lesson_started", "concept_understood", "practice_completed"},
    )["allowed"]


def test_repeated_milestones_are_idempotently_eligible():
    assert milestone_progression("concept_understood", {"concept_understood"})["allowed"]


def test_unknown_milestones_are_rejected():
    assert milestone_progression("award_points", {"lesson_started"}) == {
        "phase": None, "required": None, "allowed": False
    }
