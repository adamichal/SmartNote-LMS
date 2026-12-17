"""The quiz metric and offline rescoring, on invented data."""

import json

import pytest

from backend.agent.eval.rescore import rescore
from backend.agent.eval.run_eval import HERE
from backend.agent.eval.scoring import score_quiz


def test_any_lecture_that_teaches_the_topic_counts():
    cited = ["02_baking#1", "03_ovens#4", "02_baking#2"]
    assert score_quiz(cited, ["02_", "03_"], 3) == {"on_topic": 3, "passed": True}
    assert score_quiz(cited, ["02_"], 3) == {"on_topic": 2, "passed": False}


def test_too_few_questions_fail_even_when_on_topic():
    assert score_quiz(["02_baking#1"], ["02_"], 3) == {"on_topic": 1, "passed": False}
    assert not score_quiz([], ["02_"], 3)["passed"]


def test_uncovered_topic_passes_only_when_refused():
    assert score_quiz([], [], 3)["passed"]
    assert not score_quiz(["02_baking#1"], [], 3)["passed"]


QUIZ_CASES = [
    {"id": "quiz-a", "course": "cooking", "topic": "bread",
     "acceptable_lectures": ["02_", "03_"], "recap_lectures": ["04_"]},
    {"id": "quiz-b", "course": "cooking", "topic": "volcanoes",
     "acceptable_lectures": [], "recap_lectures": []},
]
GRADING_CASES = [{"id": "g1", "kind": "clear", "question": "q", "answer": "a", "label": "partial"}]


def saved_run(cited: list[str]) -> dict:
    cost = {"steps": 1, "self_corrections": 0, "seconds": 2.0, "tokens": 100}
    quiz = [
        {"course": "cooking", "topic": "bread", "expected_lecture": "02_", "questions": len(cited),
         "grounded": len(cited), "details": [{"section_id": s} for s in cited], **cost},
        {"course": "cooking", "topic": "volcanoes", "expected_lecture": None, "questions": 0,
         "grounded": 0, "details": [], **cost},
    ]
    # Saved with an old label ("incorrect"); the case file now says "partial".
    grading = [{**GRADING_CASES[0], "label": "incorrect", "predicted": "partial",
                "seconds": 1.0, "tokens": 10}]
    return {"quiz": quiz, "grading": grading}


def test_rescore_uses_current_cases_and_keeps_the_original_score():
    report = {"system": "agent", "runs": [
        saved_run(["02_x#1", "03_x#1", "03_x#2"]),  # passes once lecture 3 is accepted
        saved_run(["02_x#1", "04_x#1", "03_x#2"]),  # cites a recap
    ]}
    result = rescore(report, QUIZ_CASES, GRADING_CASES)
    metrics = result["metrics"]
    assert metrics["quiz_pass_original"] == {"mean": 50.0, "min": 50.0, "max": 50.0}
    assert metrics["quiz_pass_taught"] == {"mean": 75.0, "min": 50.0, "max": 100.0}
    assert metrics["quiz_pass_recap_ok"]["mean"] == 100.0
    assert metrics["grading_accuracy"]["mean"] == 100.0
    assert metrics["grading_accuracy_saved_labels"]["mean"] == 0.0
    assert result["failures_per_run"] == [
        [], [{"id": "quiz-a", "cited_lectures": ["02", "03", "04"]}]]


def test_rescore_refuses_a_case_whose_text_changed():
    edited = [{**GRADING_CASES[0], "answer": "a different answer"}]
    with pytest.raises(ValueError, match="g1"):
        rescore({"system": "agent", "runs": [saved_run(["02_x#1"])]}, QUIZ_CASES, edited)


def test_quiz_case_file_is_well_formed():
    cases = json.loads((HERE / "quiz_cases.json").read_text(encoding="utf-8"))
    assert len({c["id"] for c in cases}) == len(cases)
    for case in cases:
        assert not set(case["acceptable_lectures"]) & set(case["recap_lectures"])
