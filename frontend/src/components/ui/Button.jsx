import { Link } from "react-router-dom";
import { cx } from "./cx";
import Icon from "./Icon";

const VARIANTS = {
  primary: "bg-brand-600 text-white shadow-sm hover:bg-brand-700",
  secondary: "border border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50",
  ghost: "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
  danger: "bg-red-600 text-white shadow-sm hover:bg-red-700",
  "danger-ghost": "text-red-600 hover:bg-red-50",
  warning: "border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100",
};

const SIZES = {
  sm: "h-8 px-3 text-sm gap-1.5",
  md: "h-10 px-4 text-sm gap-2",
  icon: "h-8 w-8 justify-center",
};

/**
 * One button for the whole app.
 *   <Button variant="primary" icon="plus" onClick={...}>קורס חדש</Button>
 *   <Button to="/courses/x" variant="secondary">פתח</Button>   (renders a router Link)
 */
export default function Button({
  variant = "secondary",
  size = "md",
  icon,
  loading = false,
  to,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}) {
  const classes = cx(
    "inline-flex shrink-0 items-center rounded-lg font-medium whitespace-nowrap transition-colors",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600",
    "disabled:pointer-events-none disabled:opacity-50",
    VARIANTS[variant],
    SIZES[size],
    className,
  );
  const content = (
    <>
      {loading ? (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
      ) : (
        icon && <Icon name={icon} size={16} />
      )}
      {children}
    </>
  );

  if (to) {
    return (
      <Link to={to} className={classes} {...rest}>
        {content}
      </Link>
    );
  }
  return (
    <button type={type} className={classes} disabled={disabled || loading} {...rest}>
      {content}
    </button>
  );
}
