import { cx } from "./cx";
import Icon from "./Icon";

const TONES = {
  info: "border-brand-200 bg-brand-50 text-brand-900",
  success: "border-emerald-200 bg-emerald-50 text-emerald-800",
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  error: "border-red-200 bg-red-50 text-red-700",
};
const ICONS = { info: "alert", success: "check", warning: "alert", error: "alert" };

export default function Alert({ tone = "info", className, children }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cx("flex items-start gap-2 rounded-xl border px-4 py-3 text-sm", TONES[tone], className)}
    >
      <Icon name={ICONS[tone]} size={16} className="mt-0.5 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
