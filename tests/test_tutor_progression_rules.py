"""Deterministic tutor milestone progression rules and endpoint regression tests."""

import importlib

from flask import Flask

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


def _post_milestone(monkeypatch, payload, existing, subjects=None, records=None):
    module = importlib.import_module("mhs.api.tutor_api")
    auth_module = importlib.import_module("mhs.auth")
    app = Flask(__name__)
    writes = []
    fake_user = lambda: {"id": "synthetic-learner"}
    # login_required resolves current_user in mhs.auth; the view also uses
    # the symbol imported into tutor_api. Patch both without bypassing auth.
    monkeypatch.setattr(auth_module, "current_user", fake_user)
    monkeypatch.setattr(module, "current_user", fake_user)
    monkeypatch.setattr(module, "is_same_origin", lambda request: True)
    monkeypatch.setattr(module.db, "query", lambda sql, params: existing)
    monkeypatch.setattr(module.db, "execute", lambda sql, params: writes.append(params))
    catalogue = subjects if subjects is not None else [{"name": "Mathematics", "slug": "mathematics"}]
    topic_bank = records if records is not None else {"mathematics": {"topics": [{"title": "Fractions"}]}}
    monkeypatch.setattr(module.curriculum, "list_subjects", lambda: catalogue)
    monkeypatch.setattr(module.curriculum, "get_subject", lambda slug: topic_bank.get(slug))
    with app.test_request_context(
        "/api/tutor/milestones", method="POST", json=payload
    ):
        response = module.save_milestone()
    if isinstance(response, tuple):
        body, status = response
    else:
        body, status = response, 200
    return body.get_json(), status, writes


def test_endpoint_saves_later_milestone_after_prerequisite(monkeypatch):
    body, status, writes = _post_milestone(
        monkeypatch,
        {
            "subject": "Mathematics",
            "topic": "Fractions",
            "phase": "foundation",
            "milestone_key": "concept_understood",
        },
        [{"milestone_key": "lesson_started"}],
    )
    assert status == 200
    assert body == {"success": True, "saved": True}
    assert writes == [
        ("synthetic-learner", "Mathematics", "Fractions", "foundation", "concept_understood")
    ]


def test_endpoint_rejects_later_milestone_without_prerequisite(monkeypatch):
    body, status, writes = _post_milestone(
        monkeypatch,
        {
            "subject": "Mathematics",
            "topic": "Fractions",
            "phase": "practice",
            "milestone_key": "practice_completed",
        },
        [],
    )
    assert status == 409
    assert body["code"] == "milestone_prerequisite_missing"
    assert writes == []


def test_endpoint_rejects_client_phase_tampering_before_database_read(monkeypatch):
    body, status, writes = _post_milestone(
        monkeypatch,
        {
            "subject": "Mathematics",
            "topic": "Fractions",
            "phase": "mastery",
            "milestone_key": "concept_understood",
        },
        [],
    )
    assert status == 400
    assert body["code"] == "milestone_phase_mismatch"
    assert writes == []


def test_endpoint_rejects_unknown_subject_without_writing_progress(monkeypatch):
    body, status, writes = _post_milestone(
        monkeypatch,
        {
            "subject": "Imaginary Subject",
            "topic": "Fractions",
            "phase": "foundation",
            "milestone_key": "lesson_started",
        },
        [],
    )
    assert status == 404
    assert body["code"] == "curriculum_topic_not_found"
    assert writes == []


def test_endpoint_rejects_unknown_topic_without_writing_progress(monkeypatch):
    body, status, writes = _post_milestone(
        monkeypatch,
        {
            "subject": "Mathematics",
            "topic": "Imaginary Topic",
            "phase": "foundation",
            "milestone_key": "lesson_started",
        },
        [],
    )
    assert status == 404
    assert body["code"] == "curriculum_topic_not_found"
    assert writes == []
