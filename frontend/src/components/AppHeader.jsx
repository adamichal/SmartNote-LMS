import { Link, NavLink } from "react-router-dom";
import { Icon } from "./ui";

export default function AppHeader() {
  return (
    <header className="app-header border-b border-slate-200/80 bg-white/85 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <Link to="/" className="flex items-center gap-3 rounded-lg focus-visible:outline-2 focus-visible:outline-brand-600">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-gold-200 shadow-sm">
            <Icon name="notebook" size={20} />
          </span>
          <div className="leading-tight">
            <p className="text-base font-bold text-slate-900">SmartNote</p>
            <p className="text-xs text-slate-500">מחברות לימוד מהרצאות</p>
          </div>
        </Link>
        <nav className="flex items-center gap-1">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                isActive ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100"
              }`
            }
          >
            כל הקורסים
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
