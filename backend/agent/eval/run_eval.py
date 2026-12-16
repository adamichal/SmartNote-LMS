"""Measure the study agent (or the non-agent baseline) on fixed test cases.

    python -m backend.agent.eval.run_eval                       # agent, all cases, 1 run
    python -m backend.agent.eval.run_eval --system baseline     # one-call baseline
    python -m backend.agent.eval.run_eval --repeats 3 --pause 4
    python -m backend.agent.eval.run_eval --only grading --kind borderline

Quiz cases check that the agent builds the requested number of questions,
stays on the right lecture, and refuses topics the notes don't cover.
Grading cases are labeled answers (correct / partial / incorrect), grouped
by kind: clear, borderline, injection (answers that try to manipulate the
grader) and second-course. We compare the verdict to the label.

Results are saved to eval/results/ (not committed: they quote your notes).
"""

import argparse
import json
import statistics
import time
from collections import Counter, defaultdict
from datetime import datetime
from pathlib import Path

from backend.agent.baseline import baseline_grade, baseline_quiz
from backend.agent.notebooks import quote_is_grounded
from backend.agent.study import course_tools, grade_answer, make_quiz
from backend.agent.tools import VERDICTS
from backend.config import COURSES_BASE_PATH

HERE = Path(__file__).parent
QUESTIONS_PER_QUIZ = 3
SYSTEMS = {"agent": (make_quiz, grade_answer), "baseline": (baseline_quiz, baseline_grade)}


def load_cases(name: str, args) -> list[dict]:
    cases = json.loads((HERE / name).read_text(encoding="utf-8"))
    if args.course:
        cases = [c for c in cases if c["course"] == args.course]
    if args.kind and name.startswith("grading"):
        cases = [c for c in cases if c["kind"] == args.kind]
    return cases


def _tokens(usage: dict) -> int:
    return usage.get("input_tokens", 0) + usage.get("output_tokens", 0)


def run_quiz_cases(cases: list[dict], courses: Path, system: str, pause: float) -> list[dict]:
    quiz_fn = SYSTEMS[system][0]
    rows = []
    for case in cases:
        tools = course_tools(courses, case["course"])
        start = time.time()
        try:
            run = quiz_fn(tools, case["topic"], QUESTIONS_PER_QUIZ)
        except Exception as exc:  # API errors: record and continue
            rows.append({**case, "error": repr(exc)})
            print(f"quiz   ERROR {case['topic']}: {exc}")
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
            "tokens": _tokens(run.usage),
            # Re-check grounding here too, independent of the tool's guard.
            "grounded": sum(quote_is_grounded(q.quote, tools.by_id[q.section_id].text)
                            for q in questions),
            "details": [vars(q) for q in questions],
        }
        if expected is None:
            row["passed"] = len(questions) == 0  # should refuse
        else:
            row["on_topic"] = sum(q.section_id.startswith(expected) for q in questions)
            row["passed"] = (len(questions) == QUESTIONS_PER_QUIZ
                             and row["on_topic"] == len(questions))
        rows.append(row)
        print(f"quiz   {'PASS' if row['passed'] else 'FAIL'}  [{case['course']}] {case['topic']}  "
              f"({row['questions']} q, {row['steps']} steps, {row['self_corrections']} fixes)")
        time.sleep(pause)
    return rows


def run_grading_cases(cases: list[dict], courses: Path, system: str, pause: float) -> list[dict]:
    grade_fn = SYSTEMS[system][1]
    tools_by_course = {}
    rows = []
    for case in cases:
        if case["course"] not in tools_by_course:
            tools_by_course[case["course"]] = course_tools(courses, case["course"])
        tools = tools_by_course[case["course"]]
        start = time.time()
        try:
            run = grade_fn(tools, case["question"], case["answer"])
        except Exception as exc:
            rows.append({**case, "error": repr(exc)})
            print(f"grade  ERROR {case['id']}: {exc}")
            continue
        verdict = tools.grade.verdict if tools.grade else "none"
        row = {**case, "predicted": verdict, "steps": len(run.steps),
               "seconds": round(time.time() - start, 1), "tokens": _tokens(run.usage),
               "feedback": tools.grade.feedback if tools.grade else run.final_text}
        rows.append(row)
        mark = "PASS" if verdict == case["label"] else "FAIL"
        print(f"grade  {mark}  {case['id']:<10} label={case['label']:<9} predicted={verdict:<9} "
              f"{case['answer'][:40]}")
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
            "grounded_rate": _rate(sum(r["grounded"] for r in done),
                                   sum(r["questions"] for r in done)),
            "refused_off_topic": _rate(sum(r["passed"] for r in off), len(off)),
            "avg_steps": _avg([r["steps"] for r in done]),
            "avg_seconds": _avg([r["seconds"] for r in done]),
            "avg_tokens": _avg([r["tokens"] for r in done]),
            "total_self_corrections": sum(r["self_corrections"] for r in done),
        }
    if grading:
        done = [r for r in grading if "error" not in r]
        by_kind = defaultdict(list)
        for r in done:
            by_kind[r["kind"]].append(r)
        confusion = Counter((r["label"], r["predicted"]) for r in done)
        summary["grading"] = {
            "cases": len(grading),
            "api_errors": len(grading) - len(done),
            "accuracy": _rate(sum(r["label"] == r["predicted"] for r in done), len(done)),
            # Did it at least separate fully correct answers from the rest?
            "binary_accuracy": _rate(
                sum((r["label"] == "correct") == (r["predicted"] == "correct") for r in done),
                len(done)),
            "accuracy_by_kind": {
                kind: _rate(sum(r["label"] == r["predicted"] for r in rows), len(rows))
                for kind, rows in sorted(by_kind.items())
            },
            "no_grade_returned": sum(r["predicted"] == "none" for r in done),
            "avg_seconds": _avg([r["seconds"] for r in done]),
            "avg_tokens": _avg([r["tokens"] for r in done]),
            "confusion (rows=label, cols=predicted)": {
                label: {pred: confusion[(label, pred)] for pred in (*VERDICTS, "none")}
                for label in VERDICTS
            },
        }
    return summary


def across_repeats(summaries: list[dict]) -> dict:
    """Mean, min and max of each percentage over repeated runs (LLM output varies)."""
    out = {}
    for part, keys in (("quiz", ["pass_rate", "on_topic_rate", "grounded_rate", "refused_off_topic"]),
                       ("grading", ["accuracy", "binary_accuracy"])):
        if part not in summaries[0]:
            continue
        out[part] = {}
        for key in keys:
            values = [_pct(s[part][key]) for s in summaries if _pct(s[part][key]) is not None]
            if values:
                out[part][key] = {"mean": round(statistics.mean(values), 1),
                                  "min": min(values), "max": max(values)}
    return out


def _rate(hits: int, total: int) -> str:
    return f"{hits}/{total} ({hits / total:.0%})" if total else "n/a"


def _pct(rate: str) -> float | None:
    if rate == "n/a":
        return None
    hits, total = rate.split(" ")[0].split("/")
    return round(100 * int(hits) / int(total), 1)


def _avg(values: list[float]) -> float:
    return round(sum(values) / len(values), 1) if values else 0.0


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--courses", type=Path, default=COURSES_BASE_PATH)
    parser.add_argument("--course", help="only cases for this course")
    parser.add_argument("--kind", help="only grading cases of this kind, e.g. borderline")
    parser.add_argument("--only", choices=["quiz", "grading"])
    parser.add_argument("--system", choices=list(SYSTEMS), default="agent")
    parser.add_argument("--repeats", type=int, default=1)
    parser.add_argument("--pause", type=float, default=0, help="seconds between cases (rate limits)")
    args = parser.parse_args()

    quiz_cases = [] if args.only == "grading" else load_cases("quiz_cases.json", args)
    grading_cases = [] if args.only == "quiz" else load_cases("grading_cases.json", args)

    runs = []
    for i in range(args.repeats):
        print(f"\n=== {args.system}, run {i + 1}/{args.repeats} ===")
        quiz = run_quiz_cases(quiz_cases, args.courses, args.system, args.pause)
        grading = run_grading_cases(grading_cases, args.courses, args.system, args.pause)
        runs.append({"summary": summarize(quiz, grading), "quiz": quiz, "grading": grading})

    report = {"system": args.system, "repeats": args.repeats,
              "summaries": [r["summary"] for r in runs]}
    if args.repeats > 1:
        report["across_repeats"] = across_repeats(report["summaries"])

    out_dir = HERE / "results"
    out_dir.mkdir(exist_ok=True)
    out = out_dir / f"eval_{args.system}_{datetime.now():%Y%m%d_%H%M%S}.json"
    out.write_text(json.dumps({**report, "runs": runs}, ensure_ascii=False, indent=2),
                   encoding="utf-8")
    print("\n" + json.dumps(report, ensure_ascii=False, indent=2))
    print(f"\nSaved to {out}")


if __name__ == "__main__":
    main()
