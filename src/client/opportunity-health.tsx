import { Badge } from "./ui";
import { AlertTriangle } from "lucide-react";
import type { RecordItem } from "../shared/modules";
export function OpportunityHealth({
  record: r,
  compact = false,
}: {
  record: RecordItem;
  compact?: boolean;
}) {
  const h = r.health;
  if (!h) return null;
  const tooltip = `Rotten: ${h.rotten_days} hari tanpa aktivitas client tercatat (ambang ${h.rotten_threshold} hari). Stagnant: ${h.stagnant_days} hari di stage yang sama (ambang ${h.stagnant_threshold} hari). Aktivitas terakhir: ${new Date(h.last_activity_at).toLocaleString("id-ID", { timeZone: "Asia/Makassar" })}. Edit data tidak mereset hitungan.`;
  if (compact) {
    return (
      <span
        title={tooltip}
        style={{
          color: h.rotten
            ? "var(--danger, #ff6b6b)"
            : h.stagnant
              ? "var(--warning, #f0b429)"
              : "inherit",
          fontWeight: h.rotten || h.stagnant ? 700 : 500,
        }}
      >
        {h.rotten ? "⚠ " : ""}Rotten {h.rotten_days} hr
        {h.stagnant_days > 0 ? ` · Stagnant ${h.stagnant_days} hr` : ""}
      </span>
    );
  }
  return (
    <span className="pipeline-tags" aria-label="Kesehatan peluang" title={tooltip}>
      <Badge tone={h.rotten ? "danger" : h.stagnant ? "warning" : ""}>
        {(h.rotten || h.stagnant) && (
          <AlertTriangle size={12} aria-label="Peringatan kesehatan peluang" />
        )}
        Rotten {h.rotten_days} hr · Stagnant {h.stagnant_days} hr
      </Badge>
    </span>
  );
}
