"""The tools the model may call, and the JSON schemas that describe them.

The model never runs code itself. It answers with "please call search_notes
with query=...", our loop runs the Python method here, and sends the result
back. Tools return plain dicts. On bad input they return {"error": ...}
instead of raising, so the model can read the error and try again.
"""

from dataclasses import asdict, dataclass, field
from pathlib import Path

from backend.agent.notebooks import (
    MIN_QUOTE_CHARS,
    SearchIndex,
    Section,
    load_course,
    quote_is_grounded,
)

MAX_SECTION_CHARS = 6000
SNIPPET_CHARS = 200
VERDICTS = ("correct", "partial", "incorrect")


@dataclass
class QuizQuestion:
    question: str
    answer: str
    quote: str
    section_id: str


@dataclass
class Grade:
    verdict: str
    feedback: str
    quote: str
    section_id: str


@dataclass
class StudyTools:
    sections: list[Section]
    index: SearchIndex = field(init=False)
    questions: list[QuizQuestion] = field(default_factory=list)
    grade: Grade | None = None
    rejected_calls: int = 0  # how often the model had to fix its own mistake

    def __post_init__(self) -> None:
        self.index = SearchIndex(self.sections)
        self.by_id = {s.id: s for s in self.sections}

    @classmethod
    def for_course(cls, course_dir: Path) -> "StudyTools":
        return cls(load_course(course_dir))

    # ---- tools -------------------------------------------------------------

    def list_lectures(self) -> dict:
        lectures: dict[str, list[str]] = {}
        for s in self.sections:
            lectures.setdefault(s.lecture, []).append(s.title)
        return {"lectures": [{"lecture": k, "sections": v} for k, v in lectures.items()]}

    def search_notes(self, query: str) -> dict:
        hits = self.index.search(query, k=5)
        return {
            "results": [
                {
                    "section_id": s.id,
                    "title": s.title,
                    "score": round(score, 2),
                    "snippet": s.text[:SNIPPET_CHARS],
                }
                for score, s in hits
            ]
        }

    def read_section(self, section_id: str) -> dict:
        section = self.by_id.get(section_id)
        if section is None:
            return self._reject(f"Unknown section_id '{section_id}'. Use search_notes first.")
        return {"section_id": section.id, "title": section.title,
                "text": section.text[:MAX_SECTION_CHARS]}

    def add_question(self, question: str, answer: str, quote: str, section_id: str) -> dict:
        error = self._check_quote(quote, section_id)
        if error:
            return self._reject(error)
        self.questions.append(QuizQuestion(question, answer, quote, section_id))
        return {"ok": True, "questions_so_far": len(self.questions)}

    def submit_grade(self, verdict: str, feedback: str, quote: str, section_id: str) -> dict:
        if verdict not in VERDICTS:
            return self._reject(f"verdict must be one of {VERDICTS}")
        error = self._check_quote(quote, section_id)
        if error:
            return self._reject(error)
        self.grade = Grade(verdict, feedback, quote, section_id)
        return {"ok": True}

    # ---- plumbing ----------------------------------------------------------

    def _check_quote(self, quote: str, section_id: str) -> str | None:
        section = self.by_id.get(section_id)
        if section is None:
            return f"Unknown section_id '{section_id}'."
        if not quote_is_grounded(quote, section.text):
            return (
                "The quote was not found word for word in that section "
                f"(minimum {MIN_QUOTE_CHARS} characters). Copy an exact sentence "
                "from read_section's text and try again."
            )
        return None

    def _reject(self, message: str) -> dict:
        self.rejected_calls += 1
        return {"error": message}

    def call(self, name: str, args: dict) -> dict:
        """Run one tool by name. This is what the agent loop uses."""
        if name not in ALL_TOOLS:
            return self._reject(f"Unknown tool '{name}'.")
        try:
            return getattr(self, name)(**args)
        except TypeError as exc:  # missing or unexpected arguments
            return self._reject(f"Bad arguments for {name}: {exc}")

    def results(self) -> dict:
        return {
            "questions": [asdict(q) for q in self.questions],
            "grade": asdict(self.grade) if self.grade else None,
        }


# ---- schemas the model sees -------------------------------------------------

def _schema(properties: dict[str, str], enum: dict | None = None) -> dict:
    props = {name: {"type": "string", "description": desc} for name, desc in properties.items()}
    for name, values in (enum or {}).items():
        props[name]["enum"] = list(values)
    return {"type": "object", "properties": props, "required": list(properties)}


QUOTE_DESC = "An exact sentence copied from the section text that supports this."

ALL_TOOLS = {
    "list_lectures": {
        "description": "List the course's lectures and their section titles.",
        "parameters": {"type": "object", "properties": {}},
    },
    "search_notes": {
        "description": "Search the student's notebooks. Returns the best matching sections.",
        "parameters": _schema({"query": "Keywords, in the notebook's language (usually Hebrew)."}),
    },
    "read_section": {
        "description": "Read the full text of one section.",
        "parameters": _schema({"section_id": "An id from search_notes."}),
    },
    "add_question": {
        "description": "Add one quiz question. Rejected if the quote is not in the section.",
        "parameters": _schema({
            "question": "The question, in Hebrew.",
            "answer": "The model answer, in Hebrew.",
            "quote": QUOTE_DESC,
            "section_id": "The section the question is based on.",
        }),
    },
    "submit_grade": {
        "description": "Record the grade for the student's answer. Call once.",
        "parameters": _schema(
            {
                "verdict": "correct, partial or incorrect.",
                "feedback": "Short feedback in Hebrew: what was right and what was missing.",
                "quote": QUOTE_DESC,
                "section_id": "The section the grade is based on.",
            },
            enum={"verdict": VERDICTS},
        ),
    },
}

QUIZ_TOOLS = ["list_lectures", "search_notes", "read_section", "add_question"]
GRADE_TOOLS = ["search_notes", "read_section", "submit_grade"]


def declarations(names: list[str]) -> list[dict]:
    return [{"name": n, **ALL_TOOLS[n]} for n in names]
