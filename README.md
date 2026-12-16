# SmartNote

**Turns lecture recordings and slides into structured Hebrew study notebooks, then quizzes you on them with an AI agent.**

SmartNote is a local-first web app built to replace a tedious task: sitting through a lecture recording and writing notes that match the slides. Give it a recording (or a transcript) and the slide deck; it transcribes the audio locally, matches the talk to the slides, and has Gemini write a complete notebook you can edit and export. A study agent then builds quizzes from your own notebooks and grades your answers, quoting the passage it relied on.

![Python](https://img.shields.io/badge/Python-3.11+-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![Gemini](https://img.shields.io/badge/Gemini_API-4285F4?logo=google&logoColor=white)
[![CI](https://github.com/adamichal/SmartNote-LMS/actions/workflows/ci.yml/badge.svg)](https://github.com/adamichal/SmartNote-LMS/actions/workflows/ci.yml)

![A finished notebook in the editor](docs/images/notebook.png)

![Course page with its lectures](docs/images/course.png)

<sub>Screenshots use a made-up demo course.</sub>

## Highlights

- **End-to-end pipeline.** FFmpeg audio extraction, offline Hebrew speech-to-text (Whisper), slide rasterizing, and Gemini synthesis into a Markdown notebook with slide images, math and diagrams.
- **Resumable and parallel.** Up to 3 lectures process at once in a background pool. Each stage is resumable: fix an input and retry from where it failed.
- **Study agent.** A tool-calling agent (hand-written loop over Gemini function calling, BM25 retrieval) that builds quizzes and grades answers. Every question and grade must quote the notebook word for word, and that is checked in code. Comes with an eval set and a non-agent baseline. [Details](backend/agent/README.md)
- **Quality checks.** Automatic checks on finished notebooks: slide coverage, image grounding, numbers that don't appear in the sources, with an audit script that measures what they catch.
- **Editing and export.** WYSIWYG editor (Markdown ⇄ HTML, KaTeX, Mermaid) and RTL-correct DOCX and PDF export.

## How it works

```mermaid
flowchart LR
    subgraph Inputs
        A[Recording<br/>MP4 / MP3] 
        T[Transcript .txt]
        P[Slides PDF]
    end
    A --> F[FFmpeg<br/>audio chunks] --> W[Whisper<br/>Hebrew, local]
    W --> G
    T --> G
    P --> S[PyMuPDF<br/>slide images + text] --> G[Gemini<br/>notebook synthesis]
    G --> N[(final_notebook.md)]
    N --> Q[Quality checks]
    N --> E[Editor + DOCX / PDF export]
    N --> AG[Study agent<br/>quiz + grading]
```

The lecture pipeline is a fixed sequence that the code controls. The study agent is different: the model chooses which tool to call next (search, read a section, add a question, grade) and when it is done. See [backend/agent/README.md](backend/agent/README.md) for the design and evaluation.

**What leaves your computer:** the transcript, slide text and course materials are sent to Google Gemini to write the notebook, and notebook passages are sent when you use the study agent. Recordings are transcribed locally and are not uploaded.

## Tech stack

| Layer | Technology |
|---|---|
| Backend | Python, FastAPI |
| Frontend | React 19, Vite, Tailwind CSS 4, React Router |
| Transcription | faster-whisper with `ivrit-ai/whisper-large-v3-turbo-ct2` (runs locally) |
| AI | Google Gemini (`google-genai`): notebook synthesis, function calling for the agent |
| Retrieval | BM25 over notebook sections, with Hebrew prefix handling |
| PDF and media | PyMuPDF, FFmpeg |
| Editor | MDXEditor, unified / remark / rehype, Turndown, KaTeX, Mermaid |
| Export | Client-side DOCX builder (JSZip), browser print-to-PDF |
| Quality | pytest, Vitest, Ruff, ESLint, GitHub Actions |

## Repository layout

```text
SmartNote-LMS/
├── backend/
│   ├── main.py              # FastAPI app, routers, startup checks
│   ├── config.py            # settings from .env
│   ├── models/              # request / response schemas
│   ├── routers/             # HTTP endpoints: courses, lectures, uploads, files, study agent
│   ├── services/
│   │   ├── storage/         # courses, lectures and uploads on disk
│   │   ├── processing/      # the lecture pipeline: audio, transcription, slides, job status
│   │   ├── ai/              # Gemini client, prompts, prompt versions
│   │   └── notebooks/       # reading, checking, extending and exporting notebooks
│   └── agent/               # study agent: loop, tools, retrieval, baseline, eval/
├── frontend/
│   └── src/
│       ├── pages/           # Dashboard, course, notebook editor, progress, quiz
│       ├── components/      # feature components; ui/ is the shared design kit
│       ├── api/             # client for the backend API
│       └── utils/           # Markdown, Mermaid and DOCX export helpers
├── tests/                   # pytest suite (invented fixtures only); tests/agent for the agent
├── scripts/                 # maintenance and audit scripts (see scripts/README.md)
├── Courses/                 # your courses and lectures (local, never committed)
└── docs/                    # USER_GUIDE.md (Hebrew walkthrough) and README images
```

## Getting started

**Prerequisites:** Python 3.11+, Node.js 18+, FFmpeg, and a [Gemini API key](https://aistudio.google.com/apikey).

```powershell
# 1. Settings
copy .env.example .env          # then set GEMINI_API_KEY and COURSES_BASE_PATH

# 2. Backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# 3. Frontend
cd frontend
npm install
cd ..
```

| Variable | What it does | Required |
|---|---|---|
| `GEMINI_API_KEY` | Gemini API key | Yes |
| `COURSES_BASE_PATH` | Absolute path to your `Courses/` folder | Yes |
| `FFMPEG_PATH` | Full path to `ffmpeg.exe`, if FFmpeg isn't on PATH | Sometimes |
| `GEMINI_MODEL` | Override the Gemini model (picked automatically by default) | No |
| `WHISPER_MODEL`, `WHISPER_DEVICE` | Override the Whisper model, or use `cuda` | No |

<details>
<summary>Installing FFmpeg on Windows</summary>

1. Download `ffmpeg-release-essentials.zip` from [gyan.dev](https://www.gyan.dev/ffmpeg/builds/).
2. Extract it to a permanent folder, e.g. `C:\ffmpeg`.
3. Add `C:\ffmpeg\bin` to PATH, or set `FFMPEG_PATH=C:/ffmpeg/bin/ffmpeg.exe` in `.env`.
4. Check in a new terminal: `ffmpeg -version`.

The backend logs whether it found FFmpeg on startup, and `/api/health` reports it too. After a pipeline run, the lecture's `pipeline.log` shows the exact FFmpeg command used.
</details>

## Running

```powershell
# Terminal 1: backend
.\.venv\Scripts\Activate.ps1
uvicorn backend.main:app --reload --port 8000 --reload-dir backend

# Terminal 2: frontend
cd frontend
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). The dev server proxies `/api` to the backend; health check at [http://localhost:8000/api/health](http://localhost:8000/api/health). `--reload-dir backend` keeps pipeline output in `Courses/` from restarting the server mid-run.

Each lecture needs the **slides PDF** and **either** a recording (MP4/MP3, transcribed locally) **or** a transcript `.txt`. Extra PDFs (articles, handouts) can be added as sources. Full walkthrough: [docs/USER_GUIDE.md](docs/USER_GUIDE.md).

## Testing

```powershell
pytest                     # backend + agent tests, no API key needed
ruff check .
cd frontend; npm test      # Vitest (DOCX export)
python -m backend.agent.eval.run_eval --help   # agent evaluation, calls Gemini
```

GitHub Actions runs Ruff and pytest on every pull request. Test fixtures are invented; real lecture notes are course material and are never committed.

## License

MIT, see [LICENSE](LICENSE).
