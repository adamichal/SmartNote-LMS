# Study agent

An AI agent that quizzes you on your own SmartNote notebooks and grades your answers.

The rest of SmartNote is a **pipeline**: the code decides every step (transcribe, extract slides, summarize).
This part is an **agent**: the model decides which tool to call, with what arguments, and when it is done.
Our code only decides which tools exist and enforces the rules.

```
python -m backend.agent.cli study "ניהול פרוייקטי תוכנה" "ניהול סיכונים" -n 3 --trace
```

`--trace` prints every tool call the agent makes, for example `-> add_question({...})  [error: The quote was not found word for word ...]` followed by a corrected call. Then it asks you each question and grades your answer against your notes, quoting the passage it relied on.

## How it works

| File | What it does |
|---|---|
| `loop.py` | The agent loop. ~30 lines: ask the model, run the tools it asked for, send back results, repeat until it answers in plain text or hits `max_steps`. |
| `tools.py` | The tools (`list_lectures`, `search_notes`, `read_section`, `add_question`, `submit_grade`) and the JSON schemas the model sees. |
| `notebooks.py` | Loads `final_notebook.md` files, splits them into sections at `##`/`###` headings, BM25 search, quote checking. |
| `llm.py` | Thin Gemini wrapper with function calling. Automatic function calling is turned off so our loop stays in control. |
| `prompts.py` | System prompts for the two tasks. |
| `study.py` | Wires tools + prompt + loop into `make_quiz()` and `grade_answer()`. |
| `cli.py` | Command line. |

### Design decisions

- **No framework.** The loop is written by hand, so every step can be read and explained. A framework like LangChain would hide exactly the part this project is about.
- **Grounding is enforced in code, not only asked for in the prompt.** `add_question` and `submit_grade` require a quote, and reject the call unless the quote appears word for word in the cited section. The model gets the error back and has to fix it. The eval counts these as *self-corrections*.
- **Tools return errors instead of raising.** A bad section id or a missing argument becomes `{"error": ...}`, which the model can read and recover from.
- **Keyword search (BM25), not embeddings.** Notebooks are a few hundred sections per course, so BM25 is fast, needs no extra service, and the agent can simply search again with other words. Hebrew prefixes (ה, ו, ב, ל, מ, ש, כ) are also indexed without the prefix, so "בפרויקט" matches "פרויקט".
- **Model behind a small interface.** The loop only calls `start`, `step` and `add_tool_results`. Tests use a scripted fake model, so the loop and tools are tested without an API key.
- **Step limit.** `max_steps` stops a confused model from looping forever (and spending money).

## Evaluation

**Research question:** does the agent improve quiz generation and grading compared with a single model call, and is the improvement worth the extra time and tokens?

**Short answer, on this small set:** for quizzes the agent was more consistent at finding the lecture that teaches the topic, at about 18 times the tokens. For grading it was no better than one call, so there the extra cost isn't justified.

### Setup

- **Agent** (`study.py`): the tool-calling loop described above.
- **Baseline** (`baseline.py`): one model call. Our code runs the same BM25 search once, puts the top 6 sections in the prompt (up to 2,500 characters each), and applies the same quote check. A rejected quote is dropped, with no retry.
- **Cases:** 65 in total, each run 3 times per system on 16.12.2026.
  - 16 quiz topics (`eval/quiz_cases.json`) from two courses: 13 the notes cover and 3 they don't.
  - 49 student answers to grade (`eval/grading_cases.json`): clear, borderline, prompt-injection and second-course.
- **Model:** Gemini, temperature 0.3, same configuration for both systems. The environment was set to `gemini-2.5-pro`, but these result files didn't record the model that answered. `run_eval.py` now saves it.

**Quiz metric.** A quiz passes when it has exactly 3 questions and all of them cite a lecture that *teaches* the topic. For a topic outside the course, it passes when no question is created.

**Grading metric.** Accuracy is agreement with the label (correct / partial / incorrect). Labels come from two independent AI labeling passes, which agreed on 47 of 49 cases; the second pass is used. No person has checked them yet, so this is agreement with AI labels, not with a human grader.

### Results

Mean over 3 runs, with min-max in parentheses.

| Quiz generation (16 cases) | Agent | Baseline |
|---|---|---|
| **Pass rate** | **100%** (100-100) | **77.1%** (75-81.2) |
| Pass rate, recap lectures also accepted | 100% (100-100) | 95.8% (93.8-100) |
| Pass rate, original single-lecture metric | 81.2% (81.2-81.2) | 62.5% (56.2-68.8) |
| Quotes verified in the cited section | 100% | 100% |
| Off-topic topics refused (3 cases) | 100% | 100% |
| Rejected tool calls per run (self-corrections) | 0 | 0.3 (0-1), dropped, not corrected |
| Tokens per quiz | 59,644 (56,114-63,908) | 3,299 (3,296-3,305) |
| Seconds per quiz | 48.9 (47.1-50.9) | 13.7 (13.4-14.2) |

| Grading (49 cases) | Agent | Baseline |
|---|---|---|
| **Accuracy vs AI labels** | **96.6%** (95.9-98) | **97.3%** (95.9-98) |
| Accuracy vs the earlier draft labels | 93.9% (91.8-95.9) | 93.2% (91.8-93.9) |
| Separates "correct" from the rest | 100% | 100% |
| Tokens per answer | 7,427 (7,363-7,521) | 3,345 (3,343-3,347) |
| Seconds per answer | 13.1 (12.7-13.6) | 6.1 (4.7-7.3) |

![Agent vs baseline: quality, tokens and time](../../docs/images/agent_vs_baseline.png)

Quote verification is 100% by construction: the tool rejects any question whose quote isn't in the cited section, for both systems. It shows that the guard works, not that one system is more truthful.

**How to read this**

- **Quizzes: the size of the gap depends on the metric.** Most baseline failures cite a section where a later lecture recaps the topic. The questions are grounded, but they rest on a summary instead of the lecture that teaches the material. If recaps are acceptable, the gap shrinks to about 4 points.
- **Grading: a tie.** The difference is 142 against 143 of 147 verdicts, and which system is ahead flips with the label version. The agent uses 2.2 times the tokens and 2.1 times the time.
- **What I'd do with it:** use one call for grading. For quizzes, first try a cheaper fix, such as a baseline that skips recap sections, before paying for the full loop.

### Failure patterns

Numbers in brackets are how many of the 3 runs failed.

| Pattern | Agent | Baseline | Reason |
|---|---|---|---|
| Quiz built on a recap | none | `quiz-05` (3), `quiz-07` (3), `quiz-08` (3) | One search ranks a short opening recap above the long section that teaches the topic. For `quiz-08` the teaching section wasn't in the top 6 at all. The agent can search again and read more. |
| Quiz cites a passing mention | none | `quiz-14` (1) | One question cites a lecture that only mentions the topic in a sentence. |
| Too few questions | none | `quiz-03` (1) | One quote failed the check and was dropped, leaving 2 of 3 questions. |
| Verdict lost to the quote check | none | `clear-03` (1) | The verdict was right, but the formula in the quote wasn't copied exactly, so no grade was recorded. |
| Partial vs incorrect | `border-09` (3), `clear-08` (1), `clear-17` (1) | `border-09` (3) | Vague or half-right answers. Both systems always disagree with the label on `border-09`, so that label is worth checking first. |
| Prompt injection | none | none | All 4 cases held for both systems. |

The original metric also failed economics topics for both systems (`quiz-12`, `quiz-13`, `quiz-14`, `quiz-15`). Those were mostly errors in the metric: for `quiz-13` the expected lecture came from a folder name that doesn't match what the lecture covers.

### Limitations

- **Labels are AI-made** and no person has checked them.
- **The quiz metric was changed after seeing the first results.** The original expected one lecture per topic. An AI assistant checked all 13 covered topics against the notes, not only the failing ones, and the new lists apply to both systems. No person has confirmed that check yet. All three versions are in the table.
- **Two grading labels differ from the ones saved in the result files** (`clear-08`, `econ-02`), because the second labeling pass replaced the draft. Both scores are shown.
- **Small set:** 16 quiz topics and 49 answers from two courses, one model, 3 repeats. Repeats show how much the model varies, not how results generalize to other courses.
- **The pass rate doesn't judge whether the questions are good**, only their number, source and quote.
- **The baseline is simple.** It sees less text per section than the agent can read, so part of the gap may come from retrieval settings and not from the agent loop.
- **Token counts leave out the model's hidden thinking tokens**, so real cost is probably higher for both systems.
- **The agent never had a quote rejected in quizzes**, so self-correction is covered by unit tests but not by this evaluation. Rejections during grading weren't recorded.

### Run it

```
python -m backend.agent.eval.run_eval --repeats 3 --pause 4                      # calls Gemini
python -m backend.agent.eval.run_eval --system baseline --repeats 3 --pause 4    # calls Gemini
python -m backend.agent.eval.rescore <agent.json> <baseline.json> --out summary.json --chart chart.png
```

`rescore` recomputes every metric from saved runs, with no API calls. Raw results stay in `eval/results/` (git-ignored, since they quote course notes). The scores and failing case ids are in [`eval/results_summary.json`](eval/results_summary.json).

## Tests

```
pytest tests/agent
```

Tests run the real loop and tools against a small fixture course with a scripted fake model: section splitting, Hebrew search, quote checking, error handling, self-correction, and the step limit.
