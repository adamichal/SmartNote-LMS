import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { createLecture, deleteLecture, exportCourseExamSummariesPdf, exportCourseNotebooksPdf, exportCourseNotebooksZip, getLectures, retryAllLecturesAi } from "../api/client";
import ConfirmDialog from "../components/ConfirmDialog";
import CourseContextPanel from "../components/CourseContextPanel";
import LectureSourcesPanel from "../components/LectureSourcesPanel";
import NewLectureForm from "../components/NewLectureForm";
import StatusBadge from "../components/StatusBadge";
import { Alert, Button, Card, EmptyState, Icon, Menu, PageHeader, Skeleton } from "../components/ui";
import { downloadCourseNotebooksDocxZip, getWordExportFont } from "../utils/wordExport";

export default function LectureList() {
  const { courseName } = useParams();
  const navigate = useNavigate();
  const decodedName = decodeURIComponent(courseName);
  const [lectures, setLectures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [lectureToDelete, setLectureToDelete] = useState(null);
  const [expandedSourcesId, setExpandedSourcesId] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingSummariesPdf, setExportingSummariesPdf] = useState(false);
  const [exportingWordZip, setExportingWordZip] = useState(false);
  const [wordExportProgress, setWordExportProgress] = useState(null);
  const [wordIncludeImages, setWordIncludeImages] = useState(true);
  const [retryingAllAi, setRetryingAllAi] = useState(false);
  const [confirmRetryAll, setConfirmRetryAll] = useState(false);
  const [retryAllMessage, setRetryAllMessage] = useState("");
  const [wordExportMessage, setWordExportMessage] = useState("");

  const loadLectures = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getLectures(decodedName);
      setLectures(data);
    } catch (err) {
      setError(typeof err.message === "string" ? err.message : "טעינת ההרצאות נכשלה");
    } finally {
      setLoading(false);
    }
  }, [decodedName]);

  useEffect(() => {
    loadLectures();
  }, [loadLectures]);

  useEffect(() => {
    const needsPolling = lectures.some(
      (lecture) => lecture.status === "pending" || lecture.status === "processing",
    );
    if (!needsPolling) return undefined;
    const intervalId = setInterval(loadLectures, 5000);
    return () => clearInterval(intervalId);
  }, [lectures, loadLectures]);

  async function handleCreateLecture(number, topic, uploads = {}) {
    const lecture = await createLecture(decodedName, number, topic, uploads);
    navigate(
      `/courses/${encodeURIComponent(decodedName)}/lectures/${encodeURIComponent(lecture.id)}/progress`,
    );
  }

  async function handleRetryAllAi() {
    // each lecture = 2 Gemini calls (notebook + exam summary), so say the numbers up front
    setRetryingAllAi(true);
    setRetryAllMessage("");
    setError("");
    try {
      const result = await retryAllLecturesAi(decodedName);
      setRetryAllMessage(
        `נשלחו ${result.queued} הרצאות לתור. 3 מעובדות במקביל — השאר יופיעו כ"ממתין" ויתחילו אוטומטית.`,
      );
      await loadLectures();
    } catch (err) {
      setError(typeof err.message === "string" ? err.message : "עיבוד AI מחדש נכשל");
    } finally {
      setRetryingAllAi(false);
      setConfirmRetryAll(false);
    }
  }

  async function handleExportCoursePdfs() {
    setExportingPdf(true);
    setError("");
    try {
      await exportCourseNotebooksPdf(decodedName);
    } catch (err) {
      setError(typeof err.message === "string" ? err.message : "הורדת המחברות נכשלה");
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleExportCourseSummariesPdf() {
    setExportingSummariesPdf(true);
    setError("");
    try {
      await exportCourseExamSummariesPdf(decodedName);
    } catch (err) {
      setError(typeof err.message === "string" ? err.message : "הורדת הסיכומים נכשלה");
    } finally {
      setExportingSummariesPdf(false);
    }
  }

  async function handleExportCoursePdfsZip() {
    setExportingZip(true);
    setError("");
    try {
      await exportCourseNotebooksZip(decodedName);
    } catch (err) {
      setError(typeof err.message === "string" ? err.message : "הורדת ZIP נכשלה");
    } finally {
      setExportingZip(false);
    }
  }

  async function handleExportCourseWord() {
    setExportingWordZip(true);
    setWordExportProgress(null);
    setWordExportMessage("");
    setError("");
    try {
      const result = await downloadCourseNotebooksDocxZip(decodedName, lectures, {
        fontId: getWordExportFont(),
        includeImages: wordIncludeImages,
        onProgress: ({ done, total, lecture }) => {
          setWordExportProgress(
            lecture
              ? { done, total, label: `הרצאה ${lecture.number}: ${lecture.topic}` }
              : { done, total },
          );
        },
      });
      if (result.failed > 0) {
        setWordExportMessage(
          `הורדו ${result.exported} מחברות. ${result.failed} נכשלו — פרטים ב-_export_errors.txt בתוך ה-ZIP.`,
        );
      } else {
        setWordExportMessage(
          `הורדו ${result.exported} מחברות. חשוב: חלצי את הקבצים מה-ZIP לפני פתיחה ב-Word (לא לפתוח ישירות מתוך הארכיון).`,
        );
      }
    } catch (err) {
      setError(typeof err.message === "string" ? err.message : "הורדת המחברות כ-Word נכשלה");
    } finally {
      setExportingWordZip(false);
      setWordExportProgress(null);
    }
  }

  async function handleConfirmDelete() {
    if (!lectureToDelete) return;
    const deletedId = lectureToDelete.id;
    setDeleting(true);
    setError("");
    setLectureToDelete(null);
    setLectures((prev) => prev.filter((l) => l.id !== deletedId));
    try {
      await deleteLecture(decodedName, deletedId);
    } catch (err) {
      await loadLectures();
      setError(typeof err.message === "string" ? err.message : "מחיקת ההרצאה נכשלה");
    } finally {
      setDeleting(false);
    }
  }

  const completedCount = lectures.filter((lecture) => lecture.status === "completed").length;

  const exporting = exportingWordZip || exportingZip || exportingPdf || exportingSummariesPdf;
  const exportLabel = exportingWordZip
    ? wordExportProgress
      ? wordExportProgress.done >= wordExportProgress.total
        ? "מסיים הורדה..."
        : `מייצא Word (${wordExportProgress.done + 1}/${wordExportProgress.total})...`
      : "מכין Word..."
    : exportingPdf
      ? "מייצא PDF..."
      : exportingSummariesPdf
        ? "מייצא סיכומים..."
        : exportingZip
          ? "מוריד ZIP..."
          : "ייצוא";
  const lecturePath = (lecture, page) =>
    `/courses/${encodeURIComponent(decodedName)}/lectures/${encodeURIComponent(lecture.id)}/${page}`;

  return (
    <div>
      <PageHeader
        back={{ to: "/", label: "כל הקורסים" }}
        title={decodedName}
        subtitle={`${lectures.length} הרצאות · ${completedCount} מחברות מוכנות`}
        actions={
          lectures.length > 0 && (
            <>
              {completedCount > 0 && (
                <Button variant="secondary" icon="graduation" to={`/courses/${encodeURIComponent(decodedName)}/quiz`}>
                  בחני אותי
                </Button>
              )}
              <Button
                variant="ghost"
                icon="refresh"
                onClick={() => setConfirmRetryAll(true)}
                disabled={retryingAllAi || exporting}
              >
                עבד AI מחדש לכולן
              </Button>
              {completedCount > 0 && (
                <Menu
                  variant="primary"
                  icon="download"
                  label={exportLabel}
                  loading={exporting}
                  disabled={exporting}
                  items={[
                    {
                      label: "כל המחברות כ-PDF אחד",
                      description: "קובץ אחד, מוכן להדפסה",
                      onClick: handleExportCoursePdfs,
                    },
                    {
                      label: "כל הסיכומים כ-PDF אחד",
                      description: "סיכומי מבחן של כל ההרצאות",
                      onClick: handleExportCourseSummariesPdf,
                    },
                    "divider",
                    {
                      label: "כל המחברות כ-Word",
                      description: wordIncludeImages ? "ZIP של קבצי Word, כולל תמונות" : "ZIP של קבצי Word, בלי תמונות",
                      onClick: handleExportCourseWord,
                    },
                    {
                      label: "ZIP עם PDF לכל הרצאה",
                      description: "קובץ PDF נפרד לכל הרצאה",
                      onClick: handleExportCoursePdfsZip,
                    },
                  ]}
                >
                  <label className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-slate-600">
                    <input
                      type="checkbox"
                      checked={wordIncludeImages}
                      onChange={(event) => setWordIncludeImages(event.target.checked)}
                      className="accent-brand-600"
                    />
                    <span>לכלול תמונות בייצוא ל-Word</span>
                  </label>
                  <div className="my-1 h-px bg-slate-100" />
                </Menu>
              )}
            </>
          )
        }
      />

      <div className="mb-6 space-y-3 empty:hidden">
        {wordExportMessage && <Alert tone="success">{wordExportMessage}</Alert>}
        {retryAllMessage && <Alert tone="warning">{retryAllMessage}</Alert>}
        {error && <Alert tone="error">{error}</Alert>}
      </div>

      <div className="mb-8 flex flex-wrap items-start gap-3">
        <NewLectureForm onCreate={handleCreateLecture} />
        <CourseContextPanel courseName={decodedName} />
      </div>

      <h2 className="mb-3 text-sm font-semibold tracking-wide text-slate-500">הרצאות</h2>

      {loading && (
        <ul className="space-y-3" aria-busy="true" aria-label="טוען הרצאות">
          {[0, 1, 2].map((i) => (
            <Card as="li" key={i} className="px-5 py-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-5 w-20 rounded-full" />
                </div>
                <div className="flex gap-2">
                  <Skeleton className="h-8 w-24 rounded-lg" />
                  <Skeleton className="h-8 w-20 rounded-lg" />
                </div>
              </div>
            </Card>
          ))}
        </ul>
      )}

      {!loading && !error && lectures.length === 0 && (
        <EmptyState
          icon="graduation"
          title="אין הרצאות בקורס זה עדיין"
          description="העלה לפחות מקור אחד: מדיה, מצגת, או תמלול."
        />
      )}

      {!loading && lectures.length > 0 && (
        <ul className="space-y-3">
          {lectures.map((lecture) => (
            <Card
              as="li"
              key={lecture.id}
              className="px-5 py-4 transition-colors hover:border-brand-200"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-[min(100%,16rem)] flex-1 items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-sm font-bold text-slate-600">
                    {lecture.number}
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{lecture.topic}</p>
                    <div className="mt-1.5">
                      <StatusBadge status={lecture.status} />
                    </div>
                    <LectureSourcesPanel
                      courseName={decodedName}
                      lectureId={lecture.id}
                      compact
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {/* show it whenever the file exists, even if the status got stuck */}
                  {(lecture.status === "completed" || lecture.has_notebook) && (
                    <Button variant="primary" size="sm" icon="notebook" to={lecturePath(lecture, "notebook")}>
                      פתח מחברת
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-expanded={expandedSourcesId === lecture.id}
                    onClick={() =>
                      setExpandedSourcesId((current) =>
                        current === lecture.id ? null : lecture.id,
                      )
                    }
                  >
                    {expandedSourcesId === lecture.id ? "הסתר מקורות" : "מקורות"}
                  </Button>
                  <Button variant="ghost" size="sm" to={lecturePath(lecture, "progress")}>
                    {lecture.status === "completed" ? "סטטוס" : "המשך עיבוד"}
                  </Button>
                  <button
                    type="button"
                    onClick={() => setLectureToDelete(lecture)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    title="מחק הרצאה"
                    aria-label={`מחק את הרצאה ${lecture.number}`}
                  >
                    <Icon name="trash" size={16} />
                  </button>
                </div>
              </div>
              {expandedSourcesId === lecture.id && (
                <LectureSourcesPanel
                  courseName={decodedName}
                  lectureId={lecture.id}
                />
              )}
            </Card>
          ))}
        </ul>
      )}

      {confirmRetryAll && (
        <ConfirmDialog
          tone="primary"
          title="עיבוד AI מחדש לכל ההרצאות"
          message={`זה יפעיל עד ${lectures.length * 2} קריאות ל-Gemini (מחברת + סיכום לכל אחת מ-${lectures.length} ההרצאות), והן בתשלום.`}
          confirmLabel="עבד מחדש"
          loadingLabel="שולח לעיבוד..."
          loading={retryingAllAi}
          onConfirm={handleRetryAllAi}
          onCancel={() => setConfirmRetryAll(false)}
        >
          <ul className="list-disc space-y-1 ps-5 text-sm text-slate-600">
            <li>העיבוד לוקח כמה דקות לכל הרצאה, 3 במקביל.</li>
            <li>התמלולים, המצגות והחומרים נשמרים.</li>
            <li>המחברות הקיימות נשמרות כגיבוי בתיקיית backup.</li>
          </ul>
        </ConfirmDialog>
      )}

      {lectureToDelete && (
        <ConfirmDialog
          title="מחיקת הרצאה"
          message={`האם למחוק את הרצאה ${lectureToDelete.number}: ${lectureToDelete.topic}? פעולה זו בלתי הפיכה.`}
          confirmLabel="מחק הרצאה"
          loading={deleting}
          onConfirm={handleConfirmDelete}
          onCancel={() => setLectureToDelete(null)}
        />
      )}
    </div>
  );
}
