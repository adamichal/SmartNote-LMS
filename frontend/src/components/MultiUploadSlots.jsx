import FileUploadInput from "./FileUploadInput";
import { Button, Icon } from "./ui";

export default function MultiUploadSlots({
  title,
  hint,
  addLabel,
  slotLabel,
  uploads,
  onChange,
  fileType,
  accept,
  emptyHint,
}) {
  function addSlot() {
    onChange([...uploads, null]);
  }

  function setUploadId(index, uploadId) {
    const next = [...uploads];
    next[index] = uploadId;
    onChange(next);
  }

  function resetUpload(index) {
    const next = [...uploads];
    next[index] = null;
    onChange(next);
  }

  function removeSlot(index) {
    onChange(uploads.filter((_, slotIndex) => slotIndex !== index));
  }

  return (
    <div className={title ? "sm:col-span-2" : ""}>
      {title && <span className="block text-sm font-medium text-slate-700">{title}</span>}
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      {uploads.length === 0 && emptyHint && (
        <p className="mt-2 text-xs text-slate-500">{emptyHint}</p>
      )}
      <div className="mt-3 space-y-2 empty:hidden">
        {uploads.map((uploadId, index) => (
          <div key={index} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">
                {slotLabel(index)}
              </span>
              <button
                type="button"
                onClick={() => removeSlot(index)}
                className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                aria-label={`הסר ${slotLabel(index)}`}
              >
                <Icon name="x" size={14} />
              </button>
            </div>
            <FileUploadInput
              id={`${fileType}-${index}`}
              label=""
              accept={accept}
              fileType={fileType}
              compact
              onUploadComplete={(id) => setUploadId(index, id)}
              onUploadReset={() => resetUpload(index)}
            />
          </div>
        ))}
      </div>
      <Button variant="ghost" size="sm" icon="plus" onClick={addSlot} className="mt-2 -ms-2">
        {addLabel.replace(/^\+\s*/, "")}
      </Button>
    </div>
  );
}
