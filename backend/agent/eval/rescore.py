"""Recompute every metric from saved result files. No API calls, no notebooks needed.

    python -m backend.agent.eval.rescore results/eval_agent_X.json results/eval_baseline_X.json
    python -m backend.agent.eval.rescore <files> --out results_summary.json --chart results.png

Use it when a metric or a label changes: the model's saved output is scored
again with today's case files, the same way for every system. Quizzes are
scored three ways, so the effect of the metric itself stays visible:

- original: the single expected lecture stored in the result file
- taught:   any lecture that teaches the topic (the main metric)
- recap_ok: also lectures that only recap the topic, e.g. in their opening

The output has counts, case ids and lecture numbers only, never note text.
"""

import argparse
import json
import statistics
from pathlib import Path

from backend.agent.eval.run_eval import HERE, QUESTIONS_PER_QUIZ, summarize
from backend.agent.eval.scoring import score_quiz

QUIZ_SCORINGS = ("original", "taught", "recap_ok")
# (key in the output, part of the summary, key in the summary)
METRICS = [
    ("quiz_on_topic", "quiz", "on_topic_rate"),
    ("quiz_quotes_verified", "quiz", "grounded_rate"),
    ("quiz_off_topic_refused", "quiz", "refused_off_topic"),
    ("quiz_self_corrections", "quiz", "total_self_corrections"),
    ("quiz_tokens", "quiz", "avg_tokens"),
    ("quiz_seconds", "quiz", "avg_seconds"),
    ("grading_accuracy", "grading", "accuracy"),
    ("grading_binary_accuracy", "grading", "binary_accuracy"),
    ("grading_tokens", "grading", "avg_tokens"),
    ("grading_seconds", "grading", "avg_seconds"),
]


def rescore_quiz(rows: list[dict], cases: list[dict], scoring: str) -> list[dict]:
    by_topic = {(c["course"], c["topic"]): c for c in cases}
    out = []
    for row in rows:
        case = by_topic[(row["course"], row["topic"])]
        if scoring == "original":
            accepted = [row["expected_lecture"]] if row["expected_lecture"] else []
        else:
            accepted = case["acceptable_lectures"]
            if scoring == "recap_ok":
                accepted = accepted + case["recap_lectures"]
        new = {**row, "id": case["id"], "acceptable_lectures": accepted}
        if "error" not in row:
            new |= score_quiz([q["section_id"] for q in row["details"]], accepted,
                              QUESTIONS_PER_QUIZ)
        out.append(new)
    return out


def relabel_grading(rows: list[dict], cases: list[dict]) -> list[dict]:
    """Swap in the current labels, but only if the case itself hasn't changed."""
    by_id = {c["id"]: c for c in cases}
    out = []
    for row in rows:
        case = by_id[row["id"]]
        if (case["question"], case["answer"]) != (row["question"], row["answer"]):
            raise ValueError(f"{row['id']} changed since this run; its label can't be reused")
        out.append({**row, "label": case["label"]})
    return out


def spread(values: list) -> dict:
    """Mean, min and max over the repeated runs. Rates like '3/4 (75%)' become percentages."""
    numbers = [_percent(v) if isinstance(v, str) else v for v in values]
    return {"mean": round(statistics.mean(numbers), 1),
            "min": round(min(numbers), 1), "max": round(max(numbers), 1)}


def _percent(rate: str) -> float:
    hits, total = rate.split(" ")[0].split("/")
    return 100 * int(hits) / int(total)


def failures(quiz: list[dict], grading: list[dict]) -> list[dict]:
    out = []
    for r in quiz:
        if "error" in r:
            out.append({"id": r["id"], "error": True})
        elif not r["passed"]:
            lectures = sorted(q["section_id"].split("_")[0] for q in r["details"])
            out.append({"id": r["id"], "cited_lectures": lectures})
    for r in grading:
        if "error" in r:
            out.append({"id": r["id"], "error": True})
        elif r["predicted"] != r["label"]:
            out.append({"id": r["id"], "label": r["label"], "predicted": r["predicted"]})
    return out


def rescore(report: dict, quiz_cases: list[dict], grading_cases: list[dict]) -> dict:
    runs = report["runs"]
    quiz = {s: [rescore_quiz(r["quiz"], quiz_cases, s) for r in runs] for s in QUIZ_SCORINGS}
    grading = [relabel_grading(r["grading"], grading_cases) for r in runs]
    main = [summarize(q, g) for q, g in zip(quiz["taught"], grading)]

    metrics = {f"quiz_pass_{s}": spread([summarize(q, [])["quiz"]["pass_rate"] for q in quiz[s]])
               for s in QUIZ_SCORINGS}
    metrics |= {name: spread([s[part][key] for s in main]) for name, part, key in METRICS}
    metrics["grading_accuracy_saved_labels"] = spread(
        [summarize([], r["grading"])["grading"]["accuracy"] for r in runs])
    return {
        "system": report["system"],
        "model": report.get("model"),  # not recorded by older runs
        "repeats": len(runs),
        "metrics": metrics,
        "failures_per_run": [failures(q, g) for q, g in zip(quiz["taught"], grading)],
    }


def markdown_table(results: list[dict]) -> str:
    def cell(m: dict) -> str:
        return f"{m['mean']:,g} ({m['min']:,g}-{m['max']:,g})"

    lines = ["| Metric | " + " | ".join(r["system"] for r in results) + " |",
             "|---|" + "---|" * len(results)]
    for name in results[0]["metrics"]:
        lines.append(f"| {name} | " + " | ".join(cell(r["metrics"][name]) for r in results) + " |")
    return "\n".join(lines)


def draw_chart(results: list[dict], path: Path) -> None:
    import matplotlib  # dev-only dependency, needed just for --chart

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    colors = {"agent": "#257de0", "baseline": "#f47230"}
    ink, muted, grid = "#191919", "#666666", "#e7e7e7"
    panels = [
        ("Quality (%)", "{:.0f}", [("quiz_pass_taught", "Quiz pass rate"),
                                   ("quiz_pass_recap_ok", "Quiz pass rate,\nrecaps accepted"),
                                   ("grading_accuracy", "Grading accuracy\n(vs AI labels)")]),
        ("Tokens per case (thousands)", "{:.1f}", [("quiz_tokens", "Quiz"),
                                                   ("grading_tokens", "Grading")]),
        ("Seconds per case", "{:.0f}", [("quiz_seconds", "Quiz"),
                                        ("grading_seconds", "Grading")]),
    ]
    fig, axes = plt.subplots(1, 3, figsize=(12, 4.4), width_ratios=[3, 2, 2])
    width = 0.32
    for ax, (title, fmt, bars) in zip(axes, panels):
        for i, result in enumerate(results):
            for x, (key, _) in enumerate(bars):
                scale = 1000 if key.endswith("_tokens") else 1
                m = {k: v / scale for k, v in result["metrics"][key].items()}
                pos = x + (i - (len(results) - 1) / 2) * (width + 0.03)
                ax.bar(pos, m["mean"], width, color=colors.get(result["system"], muted), zorder=2,
                       label=result["system"] if x == 0 else None)
                ax.errorbar(pos, m["mean"], yerr=[[max(m["mean"] - m["min"], 0)],
                                                  [max(m["max"] - m["mean"], 0)]],
                            color=ink, capsize=3, linewidth=1, zorder=3)
                ax.annotate(fmt.format(m["mean"]), (pos, m["max"]), xytext=(0, 5),
                            textcoords="offset points", ha="center", color=ink, fontsize=9)
        ax.set_title(title, loc="left", fontsize=11, color=ink)
        ax.set_xticks(range(len(bars)), [label for _, label in bars], fontsize=9)
        ax.tick_params(colors=muted, length=0)
        ax.grid(axis="y", color=grid, linewidth=0.8, zorder=0)
        ax.margins(y=0.12)
        ax.set_ylim(bottom=0)
        for side in ("top", "right", "left"):
            ax.spines[side].set_visible(False)
        ax.spines["bottom"].set_color(grid)
    handles, labels = axes[0].get_legend_handles_labels()
    fig.legend(handles, labels, loc="upper left", ncols=len(results), frameon=False,
               labelcolor=muted, bbox_to_anchor=(0.005, 1.0))
    fig.text(0.995, 0.965, "Mean of repeated runs; error bars show min-max", ha="right",
             color=muted, fontsize=9)
    fig.tight_layout(rect=(0, 0, 1, 0.93))
    fig.savefig(path, dpi=160, facecolor="white")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("files", nargs="+", type=Path, help="result files from run_eval")
    parser.add_argument("--out", type=Path, help="write the summary as JSON")
    parser.add_argument("--chart", type=Path, help="write a PNG chart (needs matplotlib)")
    args = parser.parse_args()

    quiz_cases = json.loads((HERE / "quiz_cases.json").read_text(encoding="utf-8"))
    grading_cases = json.loads((HERE / "grading_cases.json").read_text(encoding="utf-8"))
    results = [rescore(json.loads(f.read_text(encoding="utf-8")), quiz_cases, grading_cases)
               for f in args.files]

    print(markdown_table(results))
    for result in results:
        print(f"\n{result['system']} failures:")
        for i, run in enumerate(result["failures_per_run"], 1):
            print(f"  run {i}: " + ("; ".join(json.dumps(f) for f in run) or "none"))
    if args.out:
        args.out.write_text(json.dumps(results, indent=1) + "\n", encoding="utf-8")
    if args.chart:
        draw_chart(results, args.chart)


if __name__ == "__main__":
    main()
