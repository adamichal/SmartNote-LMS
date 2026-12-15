"""The two things the study agent does, wired together: tools + prompt + loop."""

from collections.abc import Callable
from pathlib import Path

from backend.agent.llm import LLM, GeminiLLM
from backend.agent.loop import AgentRun, Step, run_agent
from backend.agent.prompts import GRADE_SYSTEM, QUIZ_SYSTEM, grade_request, quiz_request
from backend.agent.tools import GRADE_TOOLS, QUIZ_TOOLS, StudyTools, declarations

# Builds a model for a given system prompt and tool list. Tests pass a fake one.
LLMFactory = Callable[[str, list[dict]], LLM]


def gemini_factory(system_prompt: str, tool_declarations: list[dict]) -> LLM:
    return GeminiLLM(system_prompt, tool_declarations)


def make_quiz(tools: StudyTools, topic: str, n_questions: int = 5,
              llm_factory: LLMFactory = gemini_factory,
              on_step: Callable[[Step], None] | None = None) -> AgentRun:
    llm = llm_factory(QUIZ_SYSTEM, declarations(QUIZ_TOOLS))
    # Each question needs roughly search + read + add, plus room for retries.
    max_steps = 6 + 4 * n_questions
    return run_agent(llm, tools, quiz_request(topic, n_questions), max_steps, on_step)


def grade_answer(tools: StudyTools, question: str, answer: str,
                 llm_factory: LLMFactory = gemini_factory,
                 on_step: Callable[[Step], None] | None = None) -> AgentRun:
    tools.grade = None
    llm = llm_factory(GRADE_SYSTEM, declarations(GRADE_TOOLS))
    return run_agent(llm, tools, grade_request(question, answer), 10, on_step)


def course_tools(courses_dir: Path, course: str) -> StudyTools:
    return StudyTools.for_course(courses_dir / course)
