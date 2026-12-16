import { Button, Modal } from "./ui";

/**
 * Confirmation dialog. `tone="danger"` (default) for deletes, `tone="primary"` for
 * non-destructive but costly actions. `loadingLabel` is shown on the confirm button while busy.
 */
export default function ConfirmDialog({
  title,
  message,
  confirmLabel,
  onConfirm,
  onCancel,
  loading,
  loadingLabel = "מוחק...",
  tone = "danger",
  children,
}) {
  return (
    <Modal
      title={title}
      description={message}
      onClose={loading ? undefined : onCancel}
      dismissible={!loading}
      footer={
        <>
          <Button variant="ghost" onClick={onCancel} disabled={loading}>
            ביטול
          </Button>
          <Button variant={tone} onClick={onConfirm} loading={loading}>
            {loading ? loadingLabel : confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}
