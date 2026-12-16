import { cx } from "./cx";

/** White surface with border + soft shadow. `interactive` adds a hover lift. */
export default function Card({ as: Tag = "div", interactive = false, className, children, ...rest }) {
  return (
    <Tag
      className={cx(
        "rounded-2xl border border-slate-200 bg-white shadow-card",
        interactive && "transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-card-hover",
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}
