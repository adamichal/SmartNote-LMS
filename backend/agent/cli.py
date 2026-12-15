"""Command line for the study agent.

    python -m backend.agent.cli study "<course>" "<topic>" [-n 3]   # quiz me, then grade me
    python -m backend.agent.cli quiz  "<course>" "<topic>" [-n 5]
    python -m backend.agent.cli grade "<course>" "<question>" "<answer>"

Add --trace to see every tool call the agent makes.
"""

import argparse
import json
import sys
from pathlib import Path

from backend.agent.loop import Step
from backend.agent.study import course_tools, grade_answer, make_quiz
from backend.config import COURSES_BASE_PATH

VERDICT_LABELS = {"correct": "נכון", "partial": "חלקי", "incorrect": "לא נכון"}


def print_step(step: Step) -> None:
    args = json.dumps(step.args, ensure_ascii=False)[:150]
    status = "error: " + step.result["error"] if "error" in step.result else "ok"
    print(f"  -> {step.tool}({args})  [{status}]", file=sys.stderr)


def main() -> None:
    parser = argparse.ArgumentParser(description="SmartNote study agent")
    parser.add_argument("--courses", type=Path, default=COURSES_BASE_PATH)
    parser.add_argument("--trace", action="store_true", help="print every tool call")
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("study", "quiz"):
        p = sub.add_parser(name)
        p.add_argument("course")
        p.add_argument("topic")
        p.add_argument("-n", type=int, default=3 if name == "study" else 5)
    g = sub.add_parser("grade")
    g.add_argument("course")
    g.add_argument("question")
    g.add_argument("answer")
    args = parser.parse_args()

    on_step = print_step if args.trace else None
    tools = course_tools(args.courses, args.course)

    if args.command == "grade":
        grade_answer(tools, args.question, args.answer, on_step=on_step)
        show_grade(tools)
        return

    run = make_quiz(tools, args.topic, args.n, on_step=on_step)
    if not tools.questions:
        print(run.final_text or "No questions were created.")
        return

    for i, q in enumerate(tools.questions, 1):
        print(f"\n{i}. {q.question}")
        if args.command == "quiz":
            print(f"   Answer: {q.answer}\n   Source: {q.section_id}")
            continue
        answer = input("   Your answer: ").strip()
        grade_answer(tools, q.question, answer, on_step=on_step)
        show_grade(tools)
        print(f"   Model answer: {q.answer}")


def show_grade(tools) -> None:
    if tools.grade is None:
        print("   The agent did not return a grade.")
        return
    print(f"   [{VERDICT_LABELS[tools.grade.verdict]}] {tools.grade.feedback}")
    print(f"   From your notes ({tools.grade.section_id}): \"{tools.grade.quote}\"")


if __name__ == "__main__":
    main()
