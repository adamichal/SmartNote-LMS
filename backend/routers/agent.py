"""HTTP endpoints for the study agent (backend/agent): build a quiz, grade an answer.

The endpoints are plain `def`, not `async def`: the agent makes blocking Gemini
calls, and FastAPI runs plain functions in a worker thread so the server stays
responsive meanwhile.
"""

import json

from fastapi import APIRouter, HTTPException

from backend.agent.loop import AgentRun
from backend.agent.notebooks import load_course
from backend.agent.study import grade_answer, make_quiz
from backend.agent.tools import StudyTools
from backend.models.schemas import (
    AgentStep,
    GradeRequest,
    GradeResponse,
    QuizRequest,
    QuizResponse,
)
from backend.services.storage.filesystem import get_course_path_or_404, get_lecture_path

router = APIRouter(prefix="/api/courses/{course_name}/quiz", tags=["study agent"])

NO_NOTEBOOKS = "אין עדיין מחברות מוכנות בקורס הזה"
AGENT_FAILED = "הסוכן לא הצליח להשלים את הבקשה"


def _tools(course_name: str, lecture_id: str | None) -> StudyTools:
    course_path = get_course_path_or_404(course_name)
    sections = load_course(course_path)
    if lecture_id:
        get_lecture_path(course_name, lecture_id)  # validates the id, 404 if missing
        sections = [s for s in sections if s.lecture == lecture_id]
    if not sections:
        raise HTTPException(status_code=404, detail=NO_NOTEBOOKS)
    return StudyTools(sections)


def _steps(run: AgentRun) -> list[AgentStep]:
    return [
        AgentStep(tool=s.tool, ok="error" not in s.result,
                  detail=json.dumps(s.args, ensure_ascii=False)[:120])
        for s in run.steps
    ]


def _run(fn, *args) -> AgentRun:
    try:
        return fn(*args)
    except RuntimeError as exc:  # e.g. GEMINI_API_KEY is not configured
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:  # API errors from Gemini
        raise HTTPException(status_code=502, detail=f"{AGENT_FAILED}: {exc}") from exc


@router.post("", response_model=QuizResponse)
def create_quiz(course_name: str, body: QuizRequest):
    tools = _tools(course_name, body.lecture_id)
    topic = body.topic.strip()
    if not topic:
        if not body.lecture_id:
            raise HTTPException(status_code=422, detail="צריך נושא או הרצאה")
        topic = "the main ideas of this lecture"
    run = _run(make_quiz, tools, topic, body.n_questions)
    return QuizResponse(
        questions=[
            {**vars(q), "lecture_id": tools.by_id[q.section_id].lecture,
             "section_title": tools.by_id[q.section_id].title}
            for q in tools.questions
        ],
        message=run.final_text,
        steps=_steps(run),
    )


@router.post("/grade", response_model=GradeResponse)
def grade(course_name: str, body: GradeRequest):
    tools = _tools(course_name, body.lecture_id)
    run = _run(grade_answer, tools, body.question, body.answer)
    g = tools.grade
    return GradeResponse(
        verdict=g.verdict if g else None,
        feedback=g.feedback if g else (run.final_text or AGENT_FAILED),
        quote=g.quote if g else "",
        section_id=g.section_id if g else "",
        section_title=tools.by_id[g.section_id].title if g else "",
        steps=_steps(run),
    )
