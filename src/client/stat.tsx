import { Badge } from "./ui";
export function Stat({
  icon: Icon,
  value,
  label,
  note,
  trend,
}: {
  icon: any;
  value: unknown;
  label: string;
  note: string;
  trend?: string;
}) {
  return (
    <div className="stat-card">
      <div className="stat-top">
        <span>{label}</span>
        <Icon size={18} />
      </div>
      <strong>{String(value ?? "—")}</strong>
      <div>
        <small>{note}</small>
        {trend && <Badge tone="success">{trend}</Badge>}
      </div>
    </div>
  );
}
