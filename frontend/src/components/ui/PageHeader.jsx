import { useEffect } from "react";
import { Link } from "react-router-dom";
import Icon from "./Icon";

/** Page title row: optional back link, title, subtitle, and actions on the opposite side. */
export default function PageHeader({ title, subtitle, back, actions }) {
  // Browser tab title follows the page heading.
  useEffect(() => {
    if (typeof title === "string" && title) document.title = `${title} · SmartNote`;
  }, [title]);

  return (
    <div className="mb-8">
      {back && (
        <Link
          to={back.to}
          className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-brand-700"
        >
          <Icon name="arrowRight" size={16} />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">{title}</h1>
          {subtitle && <p className="mt-1 text-slate-500">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}
