"""Tests that run without an API key: a scripted fake model drives the real loop and tools."""

from pathlib import Path

from backend.agent.llm import LLMReply, ToolCall
from backend.agent.loop import run_agent
from backend.agent.notebooks import load_course, quote_is_grounded, split_sections
from backend.agent.study import grade_answer, make_quiz
from backend.agent.tools import StudyTools

COURSE = Path(__file__).parent / "fixtures" / "demo_course"
RISK = "01_risk_management"


class FakeLLM:
    """Plays back a fixed list of replies and records what the loop sent it."""

    def __init__(self, replies: list[LLMReply]):
        self.replies = list(replies)
        self.tool_results: list[dict] = []

    def start(self, user_message: str) -> None:
        self.user_message = user_message

    def step(self) -> LLMReply:
        return self.replies.pop(0) if self.replies else LLMReply(text="done")

    def add_tool_results(self, results) -> None:
        self.tool_results.extend(result for _, result in results)


def call(name: str, **args) -> LLMReply:
    return LLMReply(text="", tool_calls=[ToolCall(name, args)])


def tools() -> StudyTools:
    return StudyTools(load_course(COURSE))


# ---- notebooks --------------------------------------------------------------

def test_split_sections_uses_headings_and_drops_images():
    sections = split_sections("lec", "# Title\n\nintro\n\n## A\n\nfirst\n![x](y.png)\n### B\n\nsecond")
    assert [s.title for s in sections] == ["Intro", "A", "B"]
    assert [s.id for s in sections] == ["lec#1", "lec#2", "lec#3"]
    assert "png" not in sections[1].text


def test_search_finds_the_right_section_with_hebrew_prefixes():
    t = tools()
    top = t.index.search("בנתיב הקריטי", k=1)[0][1]
    assert top.title == "הנתיב הקריטי"


def test_quote_check_ignores_formatting_but_not_content():
    text = "לכל סיכון יש הסתברות וחומרה. **תוחלת הנזק** שווה להסתברות כפול החומרה."
    assert quote_is_grounded("תוחלת הנזק שווה להסתברות כפול החומרה", text)
    assert not quote_is_grounded("תוחלת הנזק שווה להסתברות ועוד החומרה", text)
    assert not quote_is_grounded("החומרה", text)  # too short to prove anything


# ---- tools ------------------------------------------------------------------

def test_add_question_rejects_made_up_quote():
    t = tools()
    result = t.add_question("שאלה", "תשובה", "ציטוט שלא מופיע במחברת בכלל", f"{RISK}#2")
    assert "error" in result
    assert t.questions == [] and t.rejected_calls == 1


def test_unknown_tool_and_bad_args_return_errors_instead_of_crashing():
    t = tools()
    assert "error" in t.call("delete_everything", {})
    assert "error" in t.call("read_section", {"wrong_arg": 1})


# ---- loop -------------------------------------------------------------------

def test_loop_runs_tools_and_stops_when_model_answers_in_text():
    quote = "תוחלת הנזק שווה להסתברות כפול החומרה"
    llm = FakeLLM([
        call("search_notes", query="תוחלת הנזק"),
        call("read_section", section_id=f"{RISK}#2"),
        call("add_question", question="מהי תוחלת הנזק?", answer="הסתברות כפול חומרה",
             quote="ציטוט מומצא שלא קיים במחברת", section_id=f"{RISK}#2"),
        call("add_question", question="מהי תוחלת הנזק?", answer="הסתברות כפול חומרה",
             quote=quote, section_id=f"{RISK}#2"),
        LLMReply(text="Added 1 question."),
    ])
    t = tools()
    run = make_quiz(t, "סיכונים", 1, llm_factory=lambda *_: llm)

    assert run.stop_reason == "done"
    assert [s.tool for s in run.steps] == ["search_notes", "read_section", "add_question", "add_question"]
    assert "error" in llm.tool_results[2]  # the model saw its mistake...
    assert len(t.questions) == 1           # ...and fixed it on the next call
    assert run.final_text == "Added 1 question."


def test_loop_stops_at_max_steps():
    llm = FakeLLM([call("list_lectures")] * 50)
    run = run_agent(llm, tools(), "loop forever", max_steps=3)
    assert run.stop_reason == "max_steps" and len(run.steps) == 3


def test_grade_is_recorded_with_grounded_quote():
    llm = FakeLLM([
        call("submit_grade", verdict="partial", feedback="חסרה העברה",
             quote="יש ארבע אסטרטגיות: חמיקה, אימוץ, הקטנה והעברה", section_id=f"{RISK}#3"),
        LLMReply(text="graded"),
    ])
    t = tools()
    grade_answer(t, "מהן אסטרטגיות התגובה?", "חמיקה, אימוץ והקטנה", llm_factory=lambda *_: llm)
    assert t.grade is not None and t.grade.verdict == "partial"


def test_gemini_adapter_formats_tool_results():
    """Covers the Gemini-specific code that the fake model skips (no API call)."""
    from google.genai import types

    from backend.agent.llm import GeminiLLM

    llm = GeminiLLM.__new__(GeminiLLM)  # skip __init__: it needs an API key
    llm.types, llm.history = types, []
    llm.add_tool_results([(ToolCall("search_notes", {"query": "x"}, id="call-1"), {"results": []})])

    part = llm.history[0].parts[0]
    assert part.function_response.name == "search_notes"
    assert part.function_response.id == "call-1"
    assert part.function_response.response == {"results": []}
