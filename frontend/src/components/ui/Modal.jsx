import { useEffect, useId, useRef } from "react";
import { cx } from "./cx";
import Icon from "./Icon";

/**
 * Accessible dialog: closes on Esc and backdrop click, focuses the panel on open,
 * restores focus on close. Put action buttons in `footer`.
 */
export default function Modal({ title, description, onClose, footer, size = "md", children, dismissible = true }) {
  const panelRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const previous = document.activeElement;
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) {
      const autofocus = panel.querySelector("[autofocus], input, textarea, select");
      (autofocus || panel).focus();
    }
    function onKey(event) {
      if (event.key === "Escape" && dismissible) onClose?.();
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [onClose, dismissible]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && dismissible) onClose?.();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cx(
          "w-full rounded-2xl bg-white shadow-xl outline-none",
          size === "sm" && "max-w-sm",
          size === "md" && "max-w-md",
          size === "lg" && "max-w-2xl",
        )}
      >
        <div className="flex items-start justify-between gap-4 px-6 pt-5">
          <div>
            <h2 id={titleId} className="text-lg font-bold text-slate-900">{title}</h2>
            {description && <p className="mt-1 text-sm leading-relaxed text-slate-600">{description}</p>}
          </div>
          {dismissible && (
            <button
              type="button"
              onClick={onClose}
              className="-me-2 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="סגור"
            >
              <Icon name="x" size={18} />
            </button>
          )}
        </div>
        {children && <div className="px-6 pt-4">{children}</div>}
        {footer && <div className="mt-6 flex justify-end gap-2 rounded-b-2xl border-t border-slate-100 bg-slate-50/60 px-6 py-3">{footer}</div>}
        {!footer && <div className="pb-6" />}
      </div>
    </div>
  );
}
