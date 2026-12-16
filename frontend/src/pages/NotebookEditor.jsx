import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import {
  exportNotebook,
  generateExamSummary,
  getExamSummary,
  getNotebook,
  saveNotebook,
} from "../api/client";
import MarkdownPreview from "../components/MarkdownPreview";
import NotebookToc from "../components/NotebookToc";
import { Alert, Button, Menu, PageHeader, Tabs } from "../components/ui";
import VisualNotebookEditor from "../components/VisualNotebookEditor";
import { estimateReadingMinutes, extractHeadings } from "../utils/notebookMeta";
import { copyNotebookToWord, downloadNotebookDocx, getWordExportFont, setWordExportFont, WORD_FONTS } from "../utils/wordExport";
import "katex/dist/katex.min.css";

export default function NotebookEditor() {
  const { courseName, lectureId } = useParams();
  const decodedCourse = decodeURIComponent(courseName);
  const decodedLecture = decodeURIComponent(lectureId);
  const editorRef = useRef(null);

  const [viewMode, setViewMode] = useState("notebook");
  const [content, setContent] = useState("");
  const [summaryContent, setSummaryContent] = useState("");
  const [summaryAvailable, setSummaryAvailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [generatingSummary, setGeneratingSummary] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState("");
  const [message, setMessage] = useState("");
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [isDirty, setIsDirty] = useState(false);
  const [headings, setHeadings] = useState([]);
  const [activeHeadingId, setActiveHeadingId] = useState("");
  const [focusMode, setFocusMode] = useState(false);
  const [copyingToWord, setCopyingToWord] = useState(false);
  const [wordFontId, setWordFontId] = useState(() => getWordExportFont());
  const [wordIncludeImages, setWordIncludeImages] = useState(true);
  const readingMinutes = useMemo(() => estimateReadingMinutes(content), [content]);
  const summaryReadingMinutes = useMemo(
    () => estimateReadingMinutes(summaryContent),
    [summaryContent],
  );

  const loadSummary = useCallback(async () => {
    setSummaryLoading(true);
    try {
      const data = await getExamSummary(decodedCourse, decodedLecture);
      setSummaryContent(data.content);
      setSummaryAvailable(true);
    } catch {
      setSummaryContent("");
      setSummaryAvailable(false);
    } finally {
      setSummaryLoading(false);
    }
  }, [decodedCourse, decodedLecture]);

  const refreshToc = useCallback((nextHeadings) => {
    setHeadings(nextHeadings ?? []);
  }, []);

  useEffect(() => {
    async function load() {
      setLoading(true);
      setLoadError("");
      try {
        const data = await getNotebook(decodedCourse, decodedLecture);
        setContent(data.content);
        setHeadings(extractHeadings(data.content));
        setIsDirty(false);
      } catch (err) {
        setLoadError(typeof err.message === "string" ? err.message : "טעינת המחברת נכשלה");
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [decodedCourse, decodedLecture]);

  useEffect(() => {
    if (viewMode === "summary") {
      loadSummary();
    }
  }, [viewMode, loadSummary]);

  const handleGenerateSummary = useCallback(async () => {
    setGeneratingSummary(true);
    setMessage("");
    setActionError("");
    try {
      if (isDirty) {
        const markdown = editorRef.current?.getMarkdown() ?? content;
        await saveNotebook(decodedCourse, decodedLecture, markdown);
        setContent(markdown);
        editorRef.current?.markSaved();
        setIsDirty(false);
      }
      const data = await generateExamSummary(decodedCourse, decodedLecture);
      setSummaryContent(data.content);
      setSummaryAvailable(true);
      setMessage("סיכום למבחן נוצר בהצלחה");
    } catch (err) {
      setActionError(typeof err.message === "string" ? err.message : "יצירת סיכום נכשלה");
    } finally {
      setGeneratingSummary(false);
    }
  }, [content, decodedCourse, decodedLecture, isDirty]);

  function handleDownloadSummaryMd() {
    if (!summaryContent) return;
    const blob = new Blob([summaryContent], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${decodedLecture.replace(/[^\w\u0590-\u05FF.-]+/g, "_")}_exam_summary.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const handleSave = useCallback(async () => {
    setSaving(true);
    setMessage("");
    setActionError("");
    try {
      const markdown = editorRef.current?.getMarkdown() ?? content;
      await saveNotebook(decodedCourse, decodedLecture, markdown);
      setContent(markdown);
      editorRef.current?.markSaved();
      setIsDirty(false);
      setMessage("המחברת נשמרה");
    } catch (err) {
      setActionError(typeof err.message === "string" ? err.message : "שמירה נכשלה");
    } finally {
      setSaving(false);
    }
  }, [content, decodedCourse, decodedLecture]);

  useEffect(() => {
    function onKeyDown(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (!saving) handleSave();
      }
      if (event.key === "Escape" && focusMode) {
        setFocusMode(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSave, saving, focusMode]);

  useEffect(() => {
    const root = editorRef.current?.getEditorElement?.();
    if (!root || !headings.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((left, right) => left.boundingClientRect.top - right.boundingClientRect.top);
        if (visible.length > 0) {
          setActiveHeadingId(visible[0].target.id);
        }
      },
      { root, rootMargin: "-15% 0px -75% 0px", threshold: 0 },
    );

    headings.forEach((heading) => {
      const element = root.querySelector(`#${CSS.escape(heading.id)}`);
      if (element) observer.observe(element);
    });

    return () => observer.disconnect();
  }, [headings, loading, content]);

  async function handleCopyToWord() {
    setCopyingToWord(true);
    setMessage("");
    setActionError("");
    try {
      const markdown = editorRef.current?.getMarkdown() ?? content;
      await copyNotebookToWord(markdown, decodedCourse, decodedLecture, {
        fontId: wordFontId,
        includeImages: wordIncludeImages,
      });
      setMessage(
        wordIncludeImages
          ? "הועתק ללוח עם תמונות — הדביקי ב-Word עם Ctrl+V"
          : "הועתק ללוח — הדביקי ב-Word עם Ctrl+V (תמונות מוצגות כתיאור טקסט)",
      );
    } catch (err) {
      setActionError(typeof err.message === "string" ? err.message : "העתקה ל-Word נכשלה");
    } finally {
      setCopyingToWord(false);
    }
  }

  function handleWordFontChange(event) {
    const nextFont = event.target.value;
    setWordFontId(nextFont);
    setWordExportFont(nextFont);
  }

  async function handleExport(format) {
    if (format !== "docx" && isDirty) {
      setActionError("יש לשמור את המחברת לפני ייצוא");
      return;
    }

    if (format === "pdf") {
      setExporting(format);
      setMessage("");
      setActionError("");
      try {
        await exportNotebook(decodedCourse, decodedLecture, format);
        setMessage("קובץ PDF הורד בהצלחה");
      } catch (err) {
        setActionError(typeof err.message === "string" ? err.message : "ייצוא PDF נכשל");
      } finally {
        setExporting("");
      }
      return;
    }

    if (format === "docx") {
      setExporting(format);
      setMessage("");
      setActionError("");
      try {
        const markdown = editorRef.current?.getMarkdown() ?? content;
        const filename = `${decodedLecture.replace(/[^\w\u0590-\u05FF.-]+/g, "_")}_notebook.docx`;
        await downloadNotebookDocx(markdown, filename, decodedCourse, decodedLecture, {
          fontId: wordFontId,
          includeImages: wordIncludeImages,
        });
        setMessage(
          wordIncludeImages
            ? "קובץ Word הורד בהצלחה. אם Word לא נפתח — ודאי שהקובץ לא בתוך ZIP ושיש מספיק מקום בדיסק."
            : "קובץ Word הורד בהצלחה (בלי תמונות — קובץ קל יותר לפתיחה)",
        );
      } catch (err) {
        setActionError(typeof err.message === "string" ? err.message : "ייצוא Word נכשל");
      } finally {
        setExporting("");
      }
      return;
    }

    setExporting(format);
    setMessage("");
    setActionError("");
    try {
      await exportNotebook(decodedCourse, decodedLecture, format);
      setMessage(`הקובץ יוצא בפורמט ${format.toUpperCase()}`);
    } catch (err) {
      setActionError(typeof err.message === "string" ? err.message : "ייצוא נכשל");
    } finally {
      setExporting("");
    }
  }

  return (
    <div className="flex h-[calc(100vh-5.5rem)] flex-col">
      <PageHeader
        back={{ to: `/courses/${encodeURIComponent(decodedCourse)}`, label: decodedCourse }}
        title={viewMode === "notebook" ? "מחברת לימוד" : "סיכום למבחן"}
        subtitle={`${decodedLecture.replace(/_/g, " ")} · כ-${
          viewMode === "notebook" ? readingMinutes : summaryReadingMinutes
        } דקות קריאה`}
        actions={
          <>
            <Tabs
              label="תצוגה"
              value={viewMode}
              onChange={setViewMode}
              options={[
                { value: "notebook", label: "מחברת מלאה" },
                { value: "summary", label: "סיכום למבחן" },
              ]}
            />
            <Button
              variant="secondary"
              icon="graduation"
              to={`/courses/${encodeURIComponent(decodedCourse)}/quiz?lecture=${encodeURIComponent(decodedLecture)}`}
            >
              בחני אותי
            </Button>
            {viewMode === "notebook" && (
              <>
                <Button
                  variant="ghost"
                  onClick={() => setFocusMode((value) => !value)}
                  aria-pressed={focusMode}
                  className={focusMode ? "bg-brand-50 text-brand-700" : undefined}
                  title="הסתר סרגל כלים ותוכן עניינים לקריאה נוחה"
                >
                  {focusMode ? "יציאה ממצב קריאה" : "מצב קריאה"}
                </Button>
                <Menu
                  icon="download"
                  label={copyingToWord ? "מעתיק..." : exporting ? "מייצא..." : "ייצוא"}
                  loading={copyingToWord || Boolean(exporting)}
                  disabled={copyingToWord || Boolean(exporting) || loading}
                  items={[
                    {
                      label: "העתק ל-Word",
                      description: "עם נוסחאות, להדבקה ישירה במסמך",
                      onClick: handleCopyToWord,
                    },
                    {
                      label: "הורד Word",
                      description: "קובץ docx בעברית מימין לשמאל",
                      onClick: () => handleExport("docx"),
                    },
                    "divider",
                    {
                      label: "ייצוא PDF",
                      description: isDirty ? "יש לשמור קודם" : "מוכן להדפסה",
                      disabled: isDirty,
                      onClick: () => handleExport("pdf"),
                    },
                    {
                      label: "Markdown",
                      description: isDirty ? "יש לשמור קודם" : "קובץ md גולמי",
                      disabled: isDirty,
                      onClick: () => handleExport("md"),
                    },
                  ]}
                >
                  <div className="space-y-2 px-3 py-2">
                    <label className="flex items-center justify-between gap-3 text-xs text-slate-600">
                      <span>פונט ב-Word</span>
                      <select
                        value={wordFontId}
                        onChange={handleWordFontChange}
                        className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs"
                      >
                        {Object.values(WORD_FONTS).map((font) => (
                          <option key={font.id} value={font.id}>
                            {font.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-600">
                      <input
                        type="checkbox"
                        checked={wordIncludeImages}
                        onChange={(event) => setWordIncludeImages(event.target.checked)}
                        className="accent-brand-600"
                      />
                      <span>לכלול תמונות ב-Word</span>
                    </label>
                  </div>
                  <div className="my-1 h-px bg-slate-100" />
                </Menu>
                <Button variant="primary" onClick={handleSave} disabled={!isDirty} loading={saving} title="Ctrl+S">
                  {saving ? "שומר..." : "שמור"}
                </Button>
              </>
            )}
            {viewMode === "summary" && (
              <>
                <Button variant="secondary" icon="download" onClick={handleDownloadSummaryMd} disabled={!summaryContent}>
                  הורד MD
                </Button>
                <Button
                  variant="primary"
                  icon="sparkles"
                  onClick={handleGenerateSummary}
                  disabled={loading}
                  loading={generatingSummary}
                >
                  {generatingSummary ? "מייצר..." : summaryAvailable ? "רענן סיכום" : "צור סיכום"}
                </Button>
              </>
            )}
          </>
        }
      />

      {loading && (
        <div className="space-y-4 p-2" aria-busy="true" aria-label="טוען מחברת">
          <div className="h-8 w-1/2 animate-pulse rounded-lg bg-slate-200" />
          <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
          <div className="h-4 w-5/6 animate-pulse rounded bg-slate-100" />
          <div className="h-4 w-4/5 animate-pulse rounded bg-slate-100" />
          <div className="mt-6 h-6 w-1/3 animate-pulse rounded-lg bg-slate-200" />
          <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
          <div className="h-4 w-3/4 animate-pulse rounded bg-slate-100" />
          <div className="mt-6 h-6 w-2/5 animate-pulse rounded-lg bg-slate-200" />
          <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
          <div className="h-4 w-5/6 animate-pulse rounded bg-slate-100" />
          <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100" />
        </div>
      )}
      {loadError && <Alert tone="error" className="mb-4">{loadError}</Alert>}
      {actionError && <Alert tone="error" className="mb-4">{actionError}</Alert>}
      {message && <Alert tone="success" className="mb-4">{message}</Alert>}
      {isDirty && !loading && (
        <Alert tone="warning" className="mb-4">יש שינויים שלא נשמרו · Ctrl+S לשמירה</Alert>
      )}

      {!loading && !loadError && viewMode === "notebook" && (
        <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
          {!focusMode && (
            <NotebookToc
              headings={headings}
              activeId={activeHeadingId}
              onSelect={(headingId) => editorRef.current?.scrollToHeading(headingId)}
            />
          )}
          <div className="notebook-canvas min-h-0 flex-1 overflow-auto rounded-xl p-2 sm:p-4">
            <VisualNotebookEditor
              ref={editorRef}
              content={content}
              courseName={decodedCourse}
              lectureId={decodedLecture}
              onDirtyChange={setIsDirty}
              onHeadingsChange={refreshToc}
              focusMode={focusMode}
            />
          </div>
        </div>
      )}

      {!loading && !loadError && viewMode === "summary" && (
        <div className="notebook-canvas min-h-0 flex-1 overflow-auto rounded-xl">
          {summaryLoading && (
            <div className="space-y-4 p-6" aria-busy="true">
              <div className="h-6 w-1/3 animate-pulse rounded-lg bg-slate-200" />
              <div className="h-4 w-full animate-pulse rounded bg-slate-100" />
              <div className="h-4 w-5/6 animate-pulse rounded bg-slate-100" />
            </div>
          )}
          {!summaryLoading && !summaryAvailable && (
            <div className="flex flex-col items-center justify-center gap-4 p-12 text-center">
              <p className="text-slate-600">
                עדיין אין סיכום למבחן להרצאה זו. הסיכום נוצר מהמחברת המלאה.
              </p>
              <Button variant="primary" icon="sparkles" onClick={handleGenerateSummary} loading={generatingSummary}>
                {generatingSummary ? "מייצר סיכום..." : "צור סיכום למבחן"}
              </Button>
            </div>
          )}
          {!summaryLoading && summaryAvailable && (
            <MarkdownPreview
              content={summaryContent}
              courseName={decodedCourse}
              lectureId={decodedLecture}
            />
          )}
        </div>
      )}
    </div>
  );
}
