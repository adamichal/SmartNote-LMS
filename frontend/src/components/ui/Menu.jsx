import { useEffect, useRef, useState } from "react";
import { cx } from "./cx";
import Button from "./Button";
import Icon from "./Icon";

/**
 * Dropdown menu.
 *   <Menu label="ייצוא" icon="download" items={[{ label, description, onClick, disabled }, "divider", ...]} />
 */
export default function Menu({ label, icon, variant = "secondary", items, align = "end", disabled, loading, children }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function onDown(event) {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    }
    function onKey(event) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <Button
        variant={variant}
        icon={icon}
        loading={loading}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {label}
        <Icon name="chevronDown" size={14} className={cx("transition-transform", open && "rotate-180")} />
      </Button>
      {open && (
        <div
          role="menu"
          className={cx(
            "absolute top-full z-30 mt-2 w-72 overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg",
            align === "end" ? "left-0" : "right-0",
          )}
        >
          {children}
          {items?.map((item, index) =>
            item === "divider" ? (
              <div key={`d${index}`} className="my-1 h-px bg-slate-100" />
            ) : (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  item.onClick();
                }}
                className="flex w-full flex-col items-start rounded-lg px-3 py-2 text-start hover:bg-slate-50 disabled:opacity-50"
              >
                <span className="text-sm font-medium text-slate-800">{item.label}</span>
                {item.description && <span className="text-xs text-slate-500">{item.description}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
