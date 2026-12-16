import { cx } from "./cx";

/**
 * Segmented control for switching views.
 *   <Tabs value={mode} onChange={setMode} options={[{ value: "a", label: "A" }, ...]} label="תצוגה" />
 */
export default function Tabs({ value, onChange, options, label }) {
  return (
    <div role="tablist" aria-label={label} className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-card">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(option.value)}
            className={cx(
              "rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors",
              "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-600",
              active ? "bg-brand-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
