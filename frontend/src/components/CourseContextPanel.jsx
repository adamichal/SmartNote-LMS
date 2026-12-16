import { useCallback, useEffect, useState } from "react";
import {
  addCourseMaterial,
  deleteCourseMaterial,
  getCourseInfo,
  getCourseMaterials,
  updateCourseInfo,
} from "../api/client";
import ConfirmDialog from "./ConfirmDialog";
import { Alert, Button, Icon } from "./ui";
import FileUploadInput from "./FileUploadInput";

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function CourseContextPanel({ courseName }) {
  const [expanded, setExpanded] = useState(false);
  const [info, setInfo] = useState("");
  const [materials, setMaterials] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const [materialToDelete, setMaterialToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [infoData, materialsData] = await Promise.all([
        getCourseInfo(courseName),
        getCourseMaterials(courseName),
      ]);
      setInfo(infoData.content || "");
      setMaterials(materialsData);
    } catch (err) {
      setError(typeof err.message === "string" ? err.message : "טעינת נתוני הקורס נכשלה");
    } finally {
      setLoading(false);
    }
  }, [courseName]);

  useEffect(() => {
    if (expanded) {
      loadData();
    }
  }, [expanded, loadData]);

  async function handleSaveInfo() {
    setSaving(true);
    setError("");
    setSaveMessage("");
    try {
      await updateCourseInfo(courseName, info);
      setSaveMessage("התיאור נשמר");
      setTimeout(() => setSaveMessage(""), 2500);
    } catch (err) {
      setError(typeof err.message === "string" ? err.message : "שמירת התיאור נכשלה");
    } finally {
      setSaving(false);
    }
  }

  async function handleMaterialUploaded(uploadId) {
    setError("");
    await addCourseMaterial(courseName, uploadId);
  }

  async function handleConfirmDeleteMaterial() {
    if (!materialToDelete) return;
    setDeleting(true);
    setError("");
    try {
      await deleteCourseMaterial(courseName, materialToDelete);
      setMaterialToDelete(null);
      await loadData();
    } catch (err) {
      setError(typeof err.message === "string" ? err.message : "מחיקת החומר נכשלה");
    } finally {
      setDeleting(false);
    }
  }

  if (!expanded) {
    return (
      <Button variant="secondary" icon="layers" onClick={() => setExpanded(true)}>
        הקשר קורס (תיאור + חומרים משותפים)
      </Button>
    );
  }

  return (
    <div className="w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-card">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">הקשר קורס</h2>
          <p className="mt-1 text-sm text-slate-500">
            תיאור הקורס וחומרים משותפים משפרים את דיוק המחברות בכל ההרצאות.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label="סגור הקשר קורס"
        >
          <Icon name="x" size={18} />
        </button>
      </div>

      {loading && <p className="text-sm text-slate-500">טוען...</p>}
      {error && <Alert tone="error">{error}</Alert>}

      {!loading && (
        <div className="space-y-6">
          <div>
            <label htmlFor="course-info" className="block text-sm font-medium text-slate-700">
              תיאור הקורס
            </label>
            <textarea
              id="course-info"
              rows={4}
              value={info}
              onChange={(event) => setInfo(event.target.value)}
              placeholder="מטרות הקורס, קהל יעד, מושגי יסוד, סילבוס כללי..."
              className="input mt-2 text-sm"
            />
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <Button variant="primary" size="sm" onClick={handleSaveInfo} loading={saving}>
                {saving ? "שומר..." : "שמור תיאור"}
              </Button>
              {saveMessage && <span className="text-sm text-emerald-700">{saveMessage}</span>}
            </div>
          </div>

          <div>
            <p className="text-sm font-medium text-slate-700">חומרים משותפים (PDF, TXT, MD)</p>
            <p className="mt-1 text-xs text-slate-500">
              סילבוס, מאמרים, מילון מונחים — ניתן לבחור מספר קבצים בבת אחת.
            </p>
            <div className="mt-3">
              <FileUploadInput
                id="course-material-upload"
                label=""
                accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
                fileType="course_material"
                compact
                multiple
                onUploadComplete={handleMaterialUploaded}
                onAllUploadsComplete={loadData}
              />
            </div>

            {materials.length > 0 && (
              <ul className="mt-4 space-y-2">
                {materials.map((material) => (
                  <li
                    key={material.filename}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2"
                  >
                    <span className="text-sm text-slate-800" dir="ltr">
                      {material.filename}{" "}
                      <span className="text-slate-400">({formatFileSize(material.size_bytes)})</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setMaterialToDelete(material.filename)}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      aria-label={`מחק את ${material.filename}`}
                    >
                      <Icon name="trash" size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {materialToDelete && (
        <ConfirmDialog
          title="מחיקת חומר"
          message={`האם למחוק את ${materialToDelete}?`}
          confirmLabel="מחק"
          loading={deleting}
          onConfirm={handleConfirmDeleteMaterial}
          onCancel={() => setMaterialToDelete(null)}
        />
      )}
    </div>
  );
}
