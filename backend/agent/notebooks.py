"""Load SmartNote notebooks from disk and make them searchable.

A course folder looks like this (SmartNote creates it):

    Courses/<course>/<lecture folder>/final_notebook.md

We split every notebook into sections at its ## and ### headings, so the
agent can search for a small, relevant piece instead of reading whole
lectures. Search uses BM25, the same ranking function as in the Wikipedia
search engine project.
"""

import math
import re
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

NOTEBOOK_FILE = "final_notebook.md"

_HEADING = re.compile(r"^(#{2,3})\s+(.+)$")
_IMAGE = re.compile(r"!\[[^\]]*\]\([^)]*\)")  # slide images: long OCR alt text
_WORD = re.compile(r"\w+")
# Hebrew one-letter prefixes (ה, ו, ב, ל, מ, ש, כ): "בפרויקט" should match "פרויקט"
_HEBREW_PREFIXES = "הובלמשכ"


@dataclass
class Section:
    id: str  # "<lecture folder>#<n>", stable and readable for the model
    lecture: str
    title: str
    text: str


def load_course(course_dir: Path) -> list[Section]:
    """Read every lecture notebook in a course folder and split it into sections."""
    if not course_dir.is_dir():
        raise FileNotFoundError(f"Course folder not found: {course_dir}")
    sections: list[Section] = []
    for notebook in sorted(course_dir.glob(f"*/{NOTEBOOK_FILE}")):
        markdown = notebook.read_text(encoding="utf-8")
        sections.extend(split_sections(notebook.parent.name, markdown))
    return sections


def split_sections(lecture: str, markdown: str) -> list[Section]:
    sections: list[Section] = []
    title, lines = "Intro", []

    def flush() -> None:
        text = _IMAGE.sub("", "\n".join(lines)).strip()
        if _WORD.search(text):  # skip sections that are only "---" or empty
            section_id = f"{lecture}#{len(sections) + 1}"
            sections.append(Section(section_id, lecture, title, text))

    for line in markdown.splitlines():
        if line.startswith("# "):  # the lecture title, already in `lecture`
            continue
        match = _HEADING.match(line)
        if match:
            flush()
            title, lines = match.group(2).strip(), []
        else:
            lines.append(line)
    flush()
    return sections


def tokenize(text: str) -> list[str]:
    tokens = []
    for word in _WORD.findall(text.lower()):
        tokens.append(word)
        if len(word) > 3 and word[0] in _HEBREW_PREFIXES:
            tokens.append(word[1:])
    return tokens


class SearchIndex:
    """BM25 over sections. Small enough to rebuild on every run."""

    def __init__(self, sections: list[Section], k1: float = 1.5, b: float = 0.75):
        self.sections = sections
        self.k1, self.b = k1, b
        self.docs = [Counter(tokenize(s.title + " " + s.text)) for s in sections]
        self.lengths = [sum(doc.values()) for doc in self.docs]
        self.avg_length = sum(self.lengths) / max(len(self.docs), 1)
        doc_freq = Counter(term for doc in self.docs for term in doc)
        n = len(self.docs)
        self.idf = {
            term: math.log(1 + (n - df + 0.5) / (df + 0.5))
            for term, df in doc_freq.items()
        }

    def search(self, query: str, k: int = 5) -> list[tuple[float, Section]]:
        terms = set(tokenize(query))
        results = []
        for section, doc, length in zip(self.sections, self.docs, self.lengths):
            score = 0.0
            for term in terms:
                tf = doc.get(term, 0)
                if tf:
                    norm = 1 - self.b + self.b * length / self.avg_length
                    score += self.idf[term] * tf * (self.k1 + 1) / (tf + self.k1 * norm)
            if score > 0:
                results.append((score, section))
        results.sort(key=lambda pair: pair[0], reverse=True)
        return results[:k]


def normalize(text: str) -> str:
    """Ignore markdown formatting and spacing when comparing quotes."""
    text = re.sub(r"[*_`>#$]", "", text)
    text = text.replace("״", '"').replace("׳", "'")
    return " ".join(text.split())


MIN_QUOTE_CHARS = 20


def quote_is_grounded(quote: str, section_text: str) -> bool:
    """True when the quote appears word for word in the section.

    This is the agent's main guard against making things up: every question
    and every grade must point to real text from the student's notebook.
    """
    quote = normalize(quote)
    return len(quote) >= MIN_QUOTE_CHARS and quote in normalize(section_text)
