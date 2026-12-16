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

```
python -m backend.agent.eval.run_eval --course "ניהול פרוייקטי תוכנה" --pause 4
```

**Quiz cases** (`eval/quiz_cases.json`): 8 course topics plus 2 topics the notes don't cover.
- *pass*: exactly 3 questions, all from the expected lecture
- *on-topic rate*: questions that cite the expected lecture
- *grounded rate*: questions whose quote is really in the cited section (checked again, independently of the tool)
- *refused off-topic*: for topics outside the course, the agent should create no questions
- steps, self-corrections, time

**Grading cases** (`eval/grading_cases.json`): 49 labeled student answers (correct / partial / incorrect) across two courses, in four kinds: clear, borderline, prompt-injection and second-course. Labels come from two independent AI labeling passes (one drafted with the cases, one blind from a shuffled form), which agreed on 47 of 49 cases; the second pass is used. They have not yet been checked by a person, so treat grading accuracy as agreement with AI labels, not with a human grader.
- *accuracy*: agent verdict equals the label
- *binary accuracy*: did it at least separate fully correct answers from the rest
- confusion matrix, to see *which* mistakes it makes (for example, being too generous with partial answers)

Results are written to `eval/results/` (git-ignored, since they quote course notes).

### Results

First run, 15.12.2026: course "Software Project Management" (13 lecture notebooks, 234 sections), Gemini, `--pause 4`.

| Quiz | Result |
|---|---|
| Cases passed | 10/10 |
| Questions from the expected lecture | 24/24 |
| Quotes found in the cited section | 24/24 |
| Off-topic topics refused | 2/2 |
| Avg. tool calls / time per quiz | 7.6 / 55 s |
| Self-corrections | 0 |

| Grading | Result |
|---|---|
| Accuracy (3 classes) | 20/20 |
| Confusion matrix | all on the diagonal (7 correct, 6 partial, 7 incorrect) |

**What this does and doesn't show.** It's one run on one course, and most answers in the grading set are clearly right or clearly wrong, so the set is too easy to tell good graders from great ones. The run had no self-corrections, so it didn't exercise the quote-rejection path (that path is covered by unit tests). Next: harder borderline answers, a second course, and repeated runs to measure variance.

## Tests

```
pytest backend/agent
```

Tests run the real loop and tools against a small fixture course with a scripted fake model: section splitting, Hebrew search, quote checking, error handling, self-correction, and the step limit.
