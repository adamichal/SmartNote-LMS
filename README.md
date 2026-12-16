# SmartNote LMS

[![CI](https://github.com/adamichal/SmartNote-LMS/actions/workflows/ci.yml/badge.svg)](https://github.com/adamichal/SmartNote-LMS/actions/workflows/ci.yml)

SmartNote turns lecture recordings and slides into structured Hebrew study notebooks, then quizzes you on them.

It runs on your own computer. You give it a recording (or a transcript) and the slide deck, and get back a notebook you can edit, export to Word or PDF, and practice with.

![A finished notebook in the editor](docs/images/notebook.png)

<details>
<summary>More screenshots</summary>

![Course page with its lectures](docs/images/course.png)

</details>

_The screenshots show a demo course with made-up content._

## Highlights

- **Lecture to notebook.** A resumable pipeline: audio extraction, Hebrew transcription, slide extraction, AI writing and assembly. If a stage fails, you retry without starting over.
- **Transcription on your machine.** A Hebrew-tuned Whisper model runs locally, so recordings are not uploaded.
- **Built for Hebrew.** Right-to-left layout, tables and math formulas work in the editor and carry over to Word and PDF.
- **Study agent.** A tool-calling agent writes quiz questions from your notes and grades your answers. Code checks that every quote it cites really appears in the notebook.
- **Quality checks.** Each notebook gets a report on slide coverage, image placement and numbers that don't appear in the source, with no extra AI calls.

## How it works

```mermaid
flowchart LR
  REC["Recording<br/>MP4 / MP3"] --> FF["FFmpeg<br/>extract audio"] --> WH["Whisper<br/>local transcription"]
  TXT["Ready transcript"] --> GEM
  PDF["Slides PDF"] --> MU["PyMuPDF<br/>text + page images"]
  WH --> GEM["Gemini<br/>write the notebook"]
  MU --> GEM
  GEM --> NB["Notebook<br/>Markdown"]
  NB --> QC["Quality report"]
  NB --> ED["Editor"] --> EX["Word / PDF"]
  NB --> AG["Study agent<br/>quiz + grading"]
```

Up to 3 lectures are processed at the same time in the background, each with its own progress page. Everything is stored as plain files under `Courses/`; there is no database.

**What leaves your computer:** the transcript, slide text and course materials are sent to Google Gemini to write the notebook, and notebook passages are sent when you use the study agent. Recordings are not.

## Study agent

The notebook pipeline is fixed: code decides every step. The study agent is different: the model decides which tool to call and when it is done, and the code sets the rules.

- The agent loop is written by hand with Gemini function calling, without a framework.
- Every question and grade must include a word-for-word quote from the notes. If the quote isn't there, the tool rejects the call and the agent has to fix it.
- Notes are searched with BM25, with handling for Hebrew prefixes.

It currently runs from the command line:

```powershell
python -m backend.agent.cli study "course name" "topic" -n 3 --trace
```

The agent has its own evaluation set. The first run passed every case, which mostly shows that the first set was too easy; harder cases, a second course and repeated runs are in progress. Design decisions, results and their limits are in the [study agent README](backend/agent/README.md).

## Tech stack

| Layer | Technology |
|---|---|
| Backend | Python, FastAPI |
| Frontend | React 19, Vite, Tailwind CSS |
| Transcription | faster-whisper, `ivrit-ai/whisper-large-v3-turbo-ct2` |
| AI | Google Gemini (`google-genai`) |
| Media and PDF | FFmpeg, PyMuPDF |
| Math | KaTeX |
| Export | Word files built in the browser (JSZip), PDF through the browser's print dialog |
| Quality | pytest, Vitest, Ruff, ESLint, GitHub Actions |

## Getting started

The commands are for Windows PowerShell.

**You need:** Python 3.11+, Node.js 20.19+ or 22.12+, [FFmpeg](https://www.gyan.dev/ffmpeg/builds/) (for recordings) and a [Gemini API key](https://aistudio.google.com/apikey).

**1. Install**

```powershell
git clone https://github.com/adamichal/SmartNote-LMS.git
cd SmartNote-LMS
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
cd frontend
npm install
cd ..
```

**2. Configure**

```powershell
copy .env.example .env
```

| Variable | What it is | Required |
|---|---|---|
| `GEMINI_API_KEY` | Google Gemini API key | Yes |
| `COURSES_BASE_PATH` | Full path to the `Courses/` folder. Replace the example path, or delete the line to use the project's own folder | No |
| `FFMPEG_PATH` | Full path to `ffmpeg.exe` | Only if FFmpeg isn't on PATH |
| `GEMINI_MODEL` | Use a specific Gemini model | No |
| `WHISPER_MODEL` | Use a different Whisper model | No |
| `WHISPER_DEVICE` | `cpu` (default) or `cuda` | No |

**3. Run**

Backend, from the project root:

```powershell
.\.venv\Scripts\Activate.ps1
uvicorn backend.main:app --reload --port 8000 --reload-dir backend
```

Frontend, in a second terminal:

```powershell
cd frontend
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). If something doesn't work, [http://localhost:8000/api/health](http://localhost:8000/api/health) shows whether FFmpeg and Gemini were found, and each lecture folder has a `pipeline.log`.

The [user guide](docs/USER_GUIDE.md) (in Hebrew) covers creating courses, uploading lectures, editing, exporting and troubleshooting.

## Project structure

```text
SmartNote-LMS/
├── backend/
│   ├── main.py            # FastAPI app
│   ├── config.py          # settings from .env
│   ├── routers/           # HTTP endpoints
│   ├── models/            # request and response schemas
│   ├── services/
│   │   ├── filesystem.py  # courses and lectures on disk
│   │   ├── export.py      # server-side exports
│   │   ├── pipeline/      # audio, transcription, slides, job runner
│   │   ├── ai/            # Gemini client, prompts, course context, summaries
│   │   ├── notebooks/     # assemble, format and style notebooks
│   │   ├── quality/       # quality checks and slide coverage
│   │   └── storage/       # uploads, job status, backups
│   └── agent/             # study agent, with its tests and eval
├── frontend/src/
│   ├── pages/             # one file per screen
│   ├── components/        # ui/ (shared kit), course/, lecture/, notebook/
│   ├── utils/             # notebook/, mermaid/, wordExport/
│   └── api/               # backend client
├── tests/                 # backend tests
├── scripts/               # maintenance scripts (see scripts/README.md)
├── docs/                  # user guide and screenshots
└── Courses/               # your data, not committed
```

## Tests

```powershell
pip install -r requirements-dev.txt
ruff check .
pytest
```

```powershell
cd frontend
npm test
```

The tests don't call Gemini and don't need an API key.

## License

[MIT](LICENSE)
