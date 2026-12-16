import { Badge } from "../ui";

const STATUS = {
  pending: { label: "ממתין", tone: "neutral" },
  processing: { label: "בעיבוד", tone: "brand", pulse: true },
  completed: { label: "הושלם", tone: "success" },
  error: { label: "שגיאה", tone: "danger" },
  unknown: { label: "לא ידוע", tone: "neutral" },
};

export default function StatusBadge({ status }) {
  const config = STATUS[status] || { ...STATUS.unknown, label: status || STATUS.unknown.label };
  return (
    <Badge tone={config.tone} dot pulse={config.pulse}>
      {config.label}
    </Badge>
  );
}
