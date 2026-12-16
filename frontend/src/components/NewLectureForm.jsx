import { useState } from "react";
import FileUploadInput from "./FileUploadInput";
import MultiUploadSlots from "./MultiUploadSlots";
import PresentationBulkUpload from "./PresentationBulkUpload";
import { Badge, Button, Icon } from "./ui";

function SourceTile({ icon, title, hint, children }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-brand-600 ring-1 ring-slate-200">
          <Icon name={icon} size={18} />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-800">{title}</p>
          {hint && <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{hint}</p>}
        </div>
      </div>
      <div className="mt-3">{children}</div>
    </div>
  );
}

export default function NewLectureForm({ onCreate }) {
  const [number, setNumber] = useState("");
  const [topic, setTopic] = useState("");
  const [mediaUploadId, setMediaUploadId] = useState(null);
  const [presentationUploadIds, setPresentationUploadIds] = useState([]);
  const [transcriptUploads, setTranscriptUploads] = useState([]);
  const [transcriptText, setTranscriptText] = useState("");
  const [extraMaterialUploads, setExtraMaterialUploads] = useState([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);

  const transcriptUploadIds = transcriptUploads.filter(Boolean);
  const extraMaterialUploadIds = extraMaterialUploads.filter(Boolean);

  const hasSource = Boolean(
    mediaUploadId
      || presentationUploadIds.length
      || transcriptUploadIds.length
      || transcriptText.trim(),
  );
  const canSubmit = hasSource;

  function resetForm() {
    setNumber("");
    setTopic("");
    setMediaUploadId(null);
    setPresentationUploadIds([]);
    setTranscriptUploads([]);
    setTranscriptText("");
    setExtraMaterialUploads([]);
    setError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const parsedNumber = parseInt(number, 10);
    if (!parsedNumber || parsedNumber < 1) {
      setError("יש להזין מספר הרצאה תקין");
      return;
    }
    if (!topic.trim()) {
      setError("יש להזין נושא");
      return;
    }
    if (!hasSource) {
      setError("יש להעלות לפחות מקור אחד: מדיה, מצגת, תמלול (קובץ או הדבקה)");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      await onCreate(parsedNumber, topic.trim(), {
        mediaUploadId,
        pdfUploadIds: presentationUploadIds,
        transcriptUploadIds,
        transcriptText: transcriptText.trim() || null,
        extraMaterialUploadIds,
      });
      resetForm();
      setExpanded(false);
    } catch (err) {
      setError(typeof err.message === "string" ? err.message : "יצירת ההרצאה נכשלה");
    } finally {
      setSubmitting(false);
    }
  }

  if (!expanded) {
    return (
      <Button variant="primary" icon="plus" onClick={() => setExpanded(true)}>
        הרצאה חדשה
      </Button>
    );
  }

  return (
    <div className="w-full rounded-2xl border border-slate-200 bg-white shadow-card">
      <form onSubmit={handleSubmit}>
        <div className="border-b border-slate-100 px-6 py-5">
          <h2 className="text-lg font-bold text-slate-900">הרצאה חדשה</h2>
          <p className="mt-1 text-sm text-slate-500">
            ממלאים פרטים, מעלים לפחות מקור אחד, וה-AI בונה מזה מחברת.
          </p>
        </div>

        <div className="space-y-8 px-6 py-6">
          <section>
            <h3 className="mb-3 text-sm font-semibold text-slate-700">1. פרטי ההרצאה</h3>
            <div className="grid gap-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
              <div>
                <label htmlFor="lecture-number" className="block text-sm font-medium text-slate-700">
                  מספר
                </label>
                <input
                  id="lecture-number"
                  type="number"
                  min="1"
                  max="999"
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                  className="input mt-1"
                  placeholder="3"
                  autoFocus
                />
              </div>
              <div>
                <label htmlFor="lecture-topic" className="block text-sm font-medium text-slate-700">
                  נושא
                </label>
                <input
                  id="lecture-topic"
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="input mt-1"
                  placeholder="מערכת העצבים"
                />
              </div>
            </div>
          </section>

          <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-700">2. מקורות</h3>
              {hasSource ? (
                <Badge tone="success" dot>יש מקור, אפשר להתחיל</Badge>
              ) : (
                <Badge tone="neutral">צריך לפחות מקור אחד, בכל שילוב</Badge>
              )}
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <SourceTile icon="video" title="הקלטה (MP4 / MP3)" hint="תומלל אוטומטית עם Whisper.">
                <FileUploadInput
                  id="media-file"
                  label=""
                  compact
                  accept=".mp4,.mp3,video/mp4,audio/mpeg,audio/mp3"
                  fileType="media"
                  onUploadComplete={setMediaUploadId}
                  onUploadReset={() => setMediaUploadId(null)}
                />
              </SourceTile>

              <SourceTile icon="slides" title="מצגות (PDF)" hint="אפשר לבחור כמה בבת אחת. כולן מקור ראשי.">
                <PresentationBulkUpload
                  bare
                  uploadIds={presentationUploadIds}
                  onChange={setPresentationUploadIds}
                />
              </SourceTile>

              <SourceTile icon="fileText" title="תמלול (TXT)" hint="אם יש תמלול, Whisper לא ירוץ.">
                <MultiUploadSlots
                  title={null}
                  addLabel="הוסף קובץ תמלול"
                  slotLabel={(index) => `תמלול #${index + 1}`}
                  uploads={transcriptUploads}
                  onChange={setTranscriptUploads}
                  fileType="transcript"
                  accept=".txt,text/plain"
                />
                {!pasteOpen && !transcriptText ? (
                  <Button variant="ghost" size="sm" icon="fileText" onClick={() => setPasteOpen(true)} className="-ms-2">
                    או הדבקת טקסט
                  </Button>
                ) : (
                  <div className="mt-2">
                    <label htmlFor="transcript-text" className="sr-only">הדבקת תמלול</label>
                    <textarea
                      id="transcript-text"
                      value={transcriptText}
                      onChange={(e) => setTranscriptText(e.target.value)}
                      rows={5}
                      dir="auto"
                      className="input text-sm"
                      placeholder="הדבק כאן את התמלול..."
                      autoFocus
                    />
                  </div>
                )}
              </SourceTile>

              <SourceTile icon="paperclip" title="חומרי עזר (לא חובה)" hint="סילבוס, מאמרים, הערות. עוזרים ל-AI, אבל לא נחשבים מקור.">
                <MultiUploadSlots
                  title={null}
                  addLabel="הוסף חומר"
                  slotLabel={(index) => `חומר #${index + 1}`}
                  uploads={extraMaterialUploads}
                  onChange={setExtraMaterialUploads}
                  fileType="lecture_extra"
                  accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
                />
              </SourceTile>
            </div>
          </section>

          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 rounded-b-2xl border-t border-slate-100 bg-slate-50/60 px-6 py-3">
          <Button
            variant="ghost"
            onClick={() => {
              resetForm();
              setPasteOpen(false);
              setExpanded(false);
            }}
          >
            ביטול
          </Button>
          <Button variant="primary" type="submit" icon="sparkles" disabled={!canSubmit} loading={submitting}>
            {submitting ? "יוצר..." : "צור הרצאה והתחל עיבוד"}
          </Button>
        </div>
      </form>
    </div>
  );
}
