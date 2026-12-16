"""A non-agent baseline, to measure whether the agent loop is worth it.

Same notebooks, same search, same quote check, same model, but no tools and
no loop: our code retrieves the top sections once, puts them in a single
prompt, and asks for JSON. If the baseline scores as well as the agent, the
agent's extra calls (time and tokens) aren't buying anything.
"""

import json
from collections.abc import Callable

from backend.agent.loop import AgentRun
from backend.agent.tools import StudyTools

TOP_SECTIONS = 6
SECTION_CHARS = 2500

# Takes a prompt, returns the model's text. Tests pass a fake one.
Generate = Callable[[str], tuple[str, dict]]


def gemini_generate(prompt: str) -> tuple[str, dict]:
    from google.genai import types

    from backend.services.ai.gemini_utils import get_client, resolve_gemini_model

    response = get_client().models.generate_content(
        model=resolve_gemini_model(),
        contents=prompt,
        config=types.GenerateContentConfig(temperature=0.3, response_mime_type="application/json"),
    )
    meta = response.usage_metadata
    usage = {"input_tokens": (meta.prompt_token_count or 0) if meta else 0,
             "output_tokens": (meta.candidates_token_count or 0) if meta else 0}
    return response.text or "", usage


def _context(tools: StudyTools, query: str) -> str:
    hits = tools.index.search(query, k=TOP_SECTIONS)
    return "\n\n".join(
        f"[section_id: {s.id}] {s.title}\n{s.text[:SECTION_CHARS]}" for _, s in hits
    ) or "(no matching sections)"


def _parse(text: str):
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return None


def baseline_quiz(tools: StudyTools, topic: str, n_questions: int,
                  generate: Generate = gemini_generate) -> AgentRun:
    prompt = f"""You build a quiz for a university student, ONLY from the notebook sections below.
Write {n_questions} questions in Hebrew on the topic: {topic}
For each question give the answer, the section_id it comes from, and a quote: an exact sentence
copied from that section that supports the answer.
If the sections don't cover the topic, return an empty list.
Return JSON: [{{"question": "...", "answer": "...", "quote": "...", "section_id": "..."}}]

Notebook sections:
{_context(tools, topic)}"""
    text, usage = generate(prompt)
    for item in _parse(text) or []:
        if isinstance(item, dict):
            # The same check as the agent's tool; failures are simply dropped (no retry).
            tools.call("add_question", {k: str(item.get(k, ""))
                                        for k in ("question", "answer", "quote", "section_id")})
    return AgentRun(final_text=text, model_turns=1, usage=usage)


def baseline_grade(tools: StudyTools, question: str, answer: str,
                   generate: Generate = gemini_generate) -> AgentRun:
    tools.grade = None
    prompt = f"""Grade a university student's answer using ONLY the notebook sections below.
Judge substance, not wording.
- correct: covers the key point(s) with no real mistake.
- partial: on the right track, but misses a key point or has a small mistake.
- incorrect: wrong, empty, or about something else.
Return JSON: {{"verdict": "correct|partial|incorrect", "feedback": "short, in Hebrew",
"quote": "an exact sentence from a section that supports the verdict", "section_id": "..."}}

Question: {question}
Student's answer: {answer}

Notebook sections:
{_context(tools, question)}"""
    text, usage = generate(prompt)
    data = _parse(text)
    if isinstance(data, dict):
        tools.call("submit_grade", {k: str(data.get(k, ""))
                                    for k in ("verdict", "feedback", "quote", "section_id")})
    return AgentRun(final_text=text, model_turns=1, usage=usage)
