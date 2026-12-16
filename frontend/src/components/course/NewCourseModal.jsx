import { useState } from "react";
import { Button, Modal } from "../ui";

export default function NewCourseModal({ onClose, onCreate }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!name.trim()) {
      setError("יש להזין שם קורס");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      await onCreate(name.trim());
      onClose();
    } catch (err) {
      setError(typeof err.message === "string" ? err.message : "יצירת הקורס נכשלה");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title="קורס חדש"
      description="אחרי יצירת הקורס אפשר להעלות אליו הרצאות."
      onClose={onClose}
      dismissible={!submitting}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            ביטול
          </Button>
          <Button variant="primary" type="submit" form="new-course-form" loading={submitting}>
            {submitting ? "יוצר..." : "צור קורס"}
          </Button>
        </>
      }
    >
      <form id="new-course-form" onSubmit={handleSubmit}>
        <label htmlFor="course-name" className="block text-sm font-medium text-slate-700">
          שם הקורס
        </label>
        <input
          id="course-name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="input mt-1.5"
          placeholder="לדוגמה: אנטומיה"
          autoFocus
          aria-invalid={Boolean(error)}
        />
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </form>
    </Modal>
  );
}
