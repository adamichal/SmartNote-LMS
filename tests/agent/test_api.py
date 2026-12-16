"""The study agent's HTTP endpoints, with a scripted fake model (no API key)."""

from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.agent import study
from backend.agent.llm import LLMReply
from backend.routers import agent as agent_router
from backend.services.storage import filesystem
from tests.agent.test_agent import RISK, FakeLLM, call

FIXTURES = Path(__file__).parent / "fixtures"
QUOTE = "תוחלת הנזק שווה להסתברות כפול החומרה"


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(filesystem, "_ensure_courses_root", lambda: FIXTURES)
    app = FastAPI()
    app.include_router(agent_router.router)
    return TestClient(app)


def use_fake_model(monkeypatch, replies):
    """Make the router's make_quiz/grade_answer use a fake model instead of Gemini."""
    llm = FakeLLM(replies)
    monkeypatch.setattr(agent_router, "make_quiz",
                        lambda tools, topic, n: study.make_quiz(tools, topic, n, llm_factory=lambda *_: llm))
    monkeypatch.setattr(agent_router, "grade_answer",
                        lambda tools, q, a: study.grade_answer(tools, q, a, llm_factory=lambda *_: llm))


def test_quiz_endpoint_returns_questions_and_steps(client, monkeypatch):
    use_fake_model(monkeypatch, [
        call("add_question", question="מהי תוחלת הנזק?", answer="הסתברות כפול חומרה",
             quote=QUOTE, section_id=f"{RISK}#2"),
        LLMReply(text="done"),
    ])
    r = client.post("/api/courses/demo_course/quiz", json={"lecture_id": RISK, "n_questions": 1})
    assert r.status_code == 200
    body = r.json()
    assert body["questions"][0]["section_title"] == "כימות הסיכון"
    assert body["questions"][0]["lecture_id"] == RISK
    assert body["steps"] == [{"tool": "add_question", "ok": True, "detail": body["steps"][0]["detail"]}]


def test_quiz_needs_topic_or_lecture(client):
    assert client.post("/api/courses/demo_course/quiz", json={}).status_code == 422


def test_unknown_course_and_bad_lecture_id(client):
    assert client.post("/api/courses/nope/quiz", json={"topic": "x"}).status_code == 404
    r = client.post("/api/courses/demo_course/quiz", json={"topic": "x", "lecture_id": "../etc"})
    assert r.status_code == 400


def test_grade_endpoint(client, monkeypatch):
    use_fake_model(monkeypatch, [
        call("submit_grade", verdict="partial", feedback="חסר החישוב",
             quote=QUOTE, section_id=f"{RISK}#2"),
        LLMReply(text="done"),
    ])
    r = client.post("/api/courses/demo_course/quiz/grade",
                    json={"question": "מהי תוחלת הנזק?", "answer": "הסתברות וחומרה"})
    assert r.status_code == 200
    assert r.json()["verdict"] == "partial"
    assert r.json()["section_title"] == "כימות הסיכון"
