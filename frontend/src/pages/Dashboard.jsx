import { useCallback, useEffect, useState } from "react";
import { createCourse, deleteCourse, getCourses } from "../api/client";
import ConfirmDialog from "../components/ConfirmDialog";
import CourseCard from "../components/course/CourseCard";
import NewCourseModal from "../components/course/NewCourseModal";
import { Alert, Button, Card, EmptyState, PageHeader, Skeleton } from "../components/ui";

export default function Dashboard() {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [courseToDelete, setCourseToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadCourses = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await getCourses();
      setCourses(data);
    } catch (err) {
      setError(typeof err.message === "string" ? err.message : "טעינת הקורסים נכשלה");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCourses();
  }, [loadCourses]);

  async function handleCreateCourse(name) {
    await createCourse(name);
    await loadCourses();
  }

  async function handleConfirmDelete() {
    if (!courseToDelete) return;
    setDeleting(true);
    setError("");
    try {
      await deleteCourse(courseToDelete.name);
      setCourseToDelete(null);
      await loadCourses();
    } catch (err) {
      setError(typeof err.message === "string" ? err.message : "מחיקת הקורס נכשלה");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="הקורסים שלי"
        subtitle="המר הרצאות למחברות לימוד מסודרות"
        actions={
          <Button variant="primary" icon="plus" onClick={() => setModalOpen(true)}>
            קורס חדש
          </Button>
        }
      />

      {error && <Alert tone="error" className="mb-6">{error}</Alert>}

      {loading && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="טוען קורסים">
          {[0, 1, 2].map((i) => (
            <Card key={i} className="p-6">
              <Skeleton className="mb-4 h-11 w-11 rounded-xl" />
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="mt-2 h-4 w-1/3" />
            </Card>
          ))}
        </div>
      )}

      {!loading && !error && courses.length === 0 && (
        <EmptyState
          icon="book"
          title="אין קורסים עדיין"
          description="צור קורס חדש והעלה את ההרצאה הראשונה שלך."
          action={
            <Button variant="primary" icon="plus" onClick={() => setModalOpen(true)}>
              קורס חדש
            </Button>
          }
        />
      )}

      {!loading && courses.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {courses.map((course) => (
            <CourseCard
              key={course.name}
              course={course}
              onDelete={setCourseToDelete}
            />
          ))}
        </div>
      )}

      {modalOpen && (
        <NewCourseModal
          onClose={() => setModalOpen(false)}
          onCreate={handleCreateCourse}
        />
      )}

      {courseToDelete && (
        <ConfirmDialog
          title="מחיקת קורס"
          message={`האם למחוק את הקורס "${courseToDelete.name}" וכל ההרצאות שבו? פעולה זו בלתי הפיכה.`}
          confirmLabel="מחק קורס"
          loading={deleting}
          onConfirm={handleConfirmDelete}
          onCancel={() => setCourseToDelete(null)}
        />
      )}
    </div>
  );
}
