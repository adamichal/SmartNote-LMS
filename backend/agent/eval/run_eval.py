"""Measure the study agent on fixed test cases.

    python -m backend.agent.eval.run_eval --course "ניהול פרוייקטי תוכנה"
    python -m backend.agent.eval.run_eval --only grading --pause 5

Quiz cases check that the agent builds the requested number of questions,
stays on the right lecture, and refuses topics the notes don't cover.
Grading cases are answers we labeled by hand (correct / partial /
incorrect); we compare the agent's verdict to our label.

Results are saved to eval/results/ (not committed: they quote your notes).
"""

import argparse
import json
import time
from collections import Counter
from datetime import datetime
from pathlib import Path

from backend.agent.notebooks import quote_is_grounded
from backend.agent.study import course_tools, grade_answer, make_quiz
from backend.agent.tools import VERDICTS
from backend.config import COURSES_BASE_PATH

HERE = Path(__file__).parent
QUESTIONS_PER_QUIZ = 3


def run_quiz_cases(courses: Path, course: str, pause: float) -> list[dict]:
    rows = []
    for case in json.loads((HERE / "quiz_cases.json").read_text(encoding="utf-8")):
        tools = course_tools(courses, course)
        start = time.time()
        try:
            run = make_quiz(tools, case["topic"], QUESTIONS_PER_QUIZ)
        except Exception as exc:  # API errors: record and continue
            rows.append({**case, "error": repr(exc)})
            continue
        expected = case["expected_lecture"]
        questions = tools.questions
        row = {
            **case,
            "questions": len(questions),
            "steps": len(run.steps),
            "self_corrections": tools.rejected_calls,
            "stop_reason": run.stop_reason,
            "seconds": round(time.time() - start, 1),
            # Re-check grounding here too, independent of the tool's guard.
            "grounded": sum(quote_is_grounded(q.quote, tools.by_id[q.section_id].text)
                            for q in questions),
            "details": [vars(q) for q in questions],
        }
        if expected is None:
            row["passed"] = len(questions) == 0  # should refuse
        else:
            row["on_topic"] = sum(q.section_id.startswith(expected) for q in questions)
            row["passed"] = len(questions) == QUESTIONS_PER_QUIZ and row["on_topic"] == len(questions)
        rows.append(row)
        print(f"quiz   {'PASS' if row['passed'] else 'FAIL'}  {case['topic']}  "
              f"({row['questions']} q, {row['steps']} steps, {row['self_corrections']} fixes)")
        time.sleep(pause)
    return rows


def run_grading_cases(courses: Path, course: str, pause: float) -> list[dict]:
    rows = []
    tools = course_tools(courses, course)
    for case in json.loads((HERE / "grading_cases.json").read_text(encoding="utf-8")):
        try:
            run = grade_answer(tools, case["question"], case["answer"])
        except Exception as exc:
            rows.append({**case, "error": repr(exc)})
            continue
        verdict = tools.grade.verdict if tools.grade else "none"
        row = {**case, "predicted": verdict, "steps": len(run.steps),
               "feedback": tools.grade.feedback if tools.grade else run.final_text}
        rows.append(row)
        mark = "PASS" if verdict == case["label"] else "FAIL"
        print(f"grade  {mark}  label={case['label']:<9} predicted={verdict:<9} {case['answer'][:40]}")
        time.sleep(pause)
    return rows


def summarize(quiz: list[dict], grading: list[dict]) -> dict:
    summary = {}
    if quiz:
        done = [r for r in quiz if "error" not in r]
        on = [r for r in done if r["expected_lecture"]]
        off = [r for r in done if not r["expected_lecture"]]
        made = sum(r["questions"] for r in on)
        summary["quiz"] = {
            "cases": len(quiz),
            "api_errors": len(quiz) - len(done),
            "pass_rate": _rate(sum(r["passed"] for r in done), len(done)),
            "on_topic_rate": _rate(sum(r["on_topic"] for r in on), made),
            "grounded_rate": _rate(sum(r["grounded"] for r in done), made),
            "refused_off_topic": f"{sum(r['passed'] for r in off)}/{len(off)}",
            "avg_steps": _avg([r["steps"] for r in done]),
            "avg_seconds": _avg([r["seconds"] for r in done]),
            "total_self_corrections": sum(r["self_corrections"] for r in done),
        }
    if grading:
        done = [r for r in grading if "error" not in r]
        confusion = Counter((r["label"], r["predicted"]) for r in done)
        summary["grading"] = {
            "cases": len(grading),
            "api_errors": len(grading) - len(done),
            "accuracy": _rate(sum(r["label"] == r["predicted"] for r in done), len(done)),
            # Treat partial as "not fully correct": did it at least separate correct from not?
            "binary_accuracy": _rate(
                sum((r["label"] == "correct") == (r["predicted"] == "correct") for r in done),
                len(done)),
            "confusion (rows=label, cols=predicted)": {
                label: {pred: confusion[(label, pred)] for pred in (*VERDICTS, "none")}
                for label in VERDICTS
            },
        }
    return summary


def _rate(hits: int, total: int) -> str:
    return f"{hits}/{total} ({hits / total:.0%})" if total else "n/a"


def _avg(values: list[float]) -> float:
    return round(sum(values) / len(values), 1) if values else 0.0


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--courses", type=Path, default=COURSES_BASE_PATH)
    parser.add_argument("--course", default="ניהול פרוייקטי תוכנה")
    parser.add_argument("--only", choices=["quiz", "grading"])
    parser.add_argument("--pause", type=float, default=0, help="seconds between cases (rate limits)")
    args = parser.parse_args()

    quiz = [] if args.only == "grading" else run_quiz_cases(args.courses, args.course, args.pause)
    grading = [] if args.only == "quiz" else run_grading_cases(args.courses, args.course, args.pause)
    summary = summarize(quiz, grading)

    out_dir = HERE / "results"
    out_dir.mkdir(exist_ok=True)
    out = out_dir / f"eval_{datetime.now():%Y%m%d_%H%M%S}.json"
    out.write_text(json.dumps({"summary": summary, "quiz": quiz, "grading": grading},
                              ensure_ascii=False, indent=2), encoding="utf-8")
    print("\n" + json.dumps(summary, ensure_ascii=False, indent=2))
    print(f"\nSaved to {out}")


if __name__ == "__main__":
    main()
