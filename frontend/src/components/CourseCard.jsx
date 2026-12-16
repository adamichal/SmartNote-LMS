import { Link } from "react-router-dom";
import { Card, Icon } from "./ui";

export default function CourseCard({ course, onDelete }) {
  const count = course.lecture_count;
  return (
    <Card interactive className="group relative overflow-hidden">
      <Link
        to={`/courses/${encodeURIComponent(course.name)}`}
        className="block p-6 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600"
      >
        <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
          <Icon name="book" size={22} />
        </span>
        <h2 className="text-lg font-bold text-slate-900">{course.name}</h2>
        <p className="mt-1.5 text-sm text-slate-500">
          {count === 0 ? "עדיין אין הרצאות" : count === 1 ? "הרצאה אחת" : `${count} הרצאות`}
        </p>
        <p className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-brand-700">
          פתח קורס
          <Icon name="arrowLeft" size={16} className="transition-transform group-hover:-translate-x-0.5" />
        </p>
      </Link>
      <button
        type="button"
        onClick={(event) => {
          event.preventDefault();
          onDelete(course);
        }}
        className="absolute left-3 top-3 rounded-lg p-2 text-slate-400 opacity-0 transition hover:bg-red-50 hover:text-red-600 focus-visible:opacity-100 group-hover:opacity-100"
        title="מחק קורס"
        aria-label={`מחק את הקורס ${course.name}`}
      >
        <Icon name="trash" size={16} />
      </button>
    </Card>
  );
}
