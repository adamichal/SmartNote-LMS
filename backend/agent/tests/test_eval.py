"""Baseline and eval bookkeeping, without an API key."""

import json

from backend.agent.baseline import baseline_grade, baseline_quiz
from backend.agent.eval.run_eval import _pct, across_repeats, summarize
from backend.agent.tests.test_agent import RISK, tools

QUOTE = "תוחלת הנזק שווה להסתברות כפול החומרה"


def fake(reply) -> callable:
    return lambda prompt: (json.dumps(reply, ensure_ascii=False), {"input_tokens": 10, "output_tokens": 5})


def test_baseline_quiz_keeps_only_grounded_questions():
    t = tools()
    reply = [
        {"question": "q1", "answer": "a1", "quote": QUOTE, "section_id": f"{RISK}#2"},
        {"question": "q2", "answer": "a2", "quote": "ציטוט מומצא שלא קיים בשום מקום", "section_id": f"{RISK}#2"},
    ]
    run = baseline_quiz(t, "סיכון", 2, generate=fake(reply))
    assert [q.question for q in t.questions] == ["q1"]
    assert run.usage == {"input_tokens": 10, "output_tokens": 5}


def test_baseline_grade_and_bad_json():
    t = tools()
    baseline_grade(t, "q", "a", generate=fake(
        {"verdict": "partial", "feedback": "f", "quote": QUOTE, "section_id": f"{RISK}#2"}))
    assert t.grade.verdict == "partial"
    baseline_grade(t, "q", "a", generate=lambda p: ("not json", {}))
    assert t.grade is None


def test_summary_by_kind_and_repeats():
    grading = [
        {"kind": "clear", "label": "correct", "predicted": "correct", "seconds": 1, "tokens": 100},
        {"kind": "borderline", "label": "partial", "predicted": "correct", "seconds": 1, "tokens": 100},
    ]
    s = summarize([], grading)["grading"]
    assert s["accuracy"] == "1/2 (50%)"
    assert s["accuracy_by_kind"] == {"borderline": "0/1 (0%)", "clear": "1/1 (100%)"}
    assert _pct("3/4 (75%)") == 75.0

    other = summarize([], [dict(grading[0]), dict(grading[1], predicted="partial")])
    agg = across_repeats([{"grading": s}, other])
    assert agg["grading"]["accuracy"] == {"mean": 75.0, "min": 50.0, "max": 100.0}
