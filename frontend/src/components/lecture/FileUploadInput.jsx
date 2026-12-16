import { useRef, useState } from "react";
import { uploadFile } from "../../api/client";

const EXTENSIONS_BY_TYPE = {
  media: [".mp4", ".mp3"],
  pdf: [".pdf"],
  pdf_extra: [".pdf", ".txt", ".md"],
  lecture_extra: [".pdf", ".txt", ".md"],
  transcript: [".txt"],
  course_material: [".pdf", ".txt", ".md"],
};

function CheckIcon() {
  return (
    <svg className="h-5 w-5 text-green-600" viewBox="0 0 20 20" fill="currentColor">
      <path
        fillRule="evenodd"
        d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.857-9.809a.75.75 0 00-1.214-.882l-3.483 4.79-1.88-1.88a.75.75 0 10-1.06 1.061l2.5 2.5a.75.75 0 001.137-.089l4-5.5z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function validateExtension(filename, fileType) {
  const extension = filename.slice(filename.lastIndexOf(".")).toLowerCase();
  const allowed = EXTENSIONS_BY_TYPE[fileType] || [];
  return allowed.includes(extension);
}

export default function FileUploadInput({
  id,
  label,
  accept,
  fileType,
  compact = false,
  multiple = false,
  onUploadComplete,
  onAllUploadsComplete,
  onUploadReset,
}) {
  const inputRef = useRef(null);
  const [fileName, setFileName] = useState("");
  const [status, setStatus] = useState("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");

  async function handleFileChange(event) {
    const selected = multiple
      ? [...(event.target.files || [])]
      : event.target.files?.[0]
        ? [event.target.files[0]]
        : [];
    if (!selected.length) return;

    const invalid = selected.find((file) => !validateExtension(file.name, fileType));
    if (invalid) {
      setError(`סוג קובץ לא נתמך: ${invalid.name}`);
      setStatus("error");
      onUploadReset?.();
      event.target.value = "";
      return;
    }

    setStatus("uploading");
    setProgress(0);
    setError("");
    onUploadReset?.();

    try {
      for (let index = 0; index < selected.length; index += 1) {
        const file = selected[index];
        setFileName(
          selected.length > 1
            ? `${index + 1}/${selected.length}: ${file.name}`
            : file.name,
        );

        const uploadId = await uploadFile(file, fileType, (fileProgress) => {
          const overall = Math.round(((index + fileProgress / 100) / selected.length) * 100);
          setProgress(overall);
        });

        await onUploadComplete?.(uploadId);
      }

      setStatus("complete");
      setFileName(
        selected.length > 1 ? `${selected.length} קבצים הועלו בהצלחה` : selected[0].name,
      );
      setProgress(100);
      await onAllUploadsComplete?.();
    } catch (err) {
      setStatus("error");
      setError(typeof err.message === "string" ? err.message : "העלאה נכשלה");
      onUploadReset?.();
      await onAllUploadsComplete?.();
    } finally {
      event.target.value = "";
    }
  }

  return (
    <div className={compact ? "" : "sm:col-span-2"}>
      {label && (
        <span className="block text-sm font-medium text-slate-700">{label}</span>
      )}
      <div className={`${label ? "mt-2" : ""} flex flex-wrap items-center gap-3`}>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={status === "uploading"}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {status === "uploading" ? "מעלה..." : multiple ? "בחר קבצים" : "בחר קובץ"}
        </button>
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={accept}
          multiple={multiple}
          onChange={handleFileChange}
          className="hidden"
        />
        {fileName && status === "complete" && (
          <span className="flex items-center gap-2 text-sm text-slate-700">
            <CheckIcon />
            <span dir="ltr">{fileName}</span>
          </span>
        )}
        {fileName && status === "uploading" && (
          <span className="text-sm text-slate-500" dir="ltr">{fileName}</span>
        )}
      </div>

      {status === "uploading" && (
        <div className="mt-3">
          <div className="h-2 overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-brand-600 transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-slate-500">{progress}%</p>
        </div>
      )}

      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}
