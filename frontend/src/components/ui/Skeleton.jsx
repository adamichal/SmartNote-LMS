import { cx } from "./cx";

export default function Skeleton({ className }) {
  return <div className={cx("animate-pulse rounded-md bg-slate-200/80", className)} aria-hidden="true" />;
}
