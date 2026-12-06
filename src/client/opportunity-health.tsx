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
  const tooltip = `Rotten: ${h.rotten_days}d without client activity (threshold ${h.rotten_threshold}d). Stagnant: ${h.stagnant_days}d in stage (threshold ${h.stagnant_threshold}d). Last activity: ${new Date(h.last_activity_at).toLocaleString("en-GB", { timeZone: "Asia/Makassar" })}.`;
  if (compact) {
    return (
      <span
        data-tooltip={tooltip}
        data-tooltip-wrap="true"
        style={{
          color: h.rotten
            ? "var(--danger, #ff6b6b)"
            : h.stagnant
              ? "var(--warning, #f0b429)"
              : "inherit",
          fontWeight: h.rotten || h.stagnant ? 700 : 500,
        }}
      >
        {h.rotten ? "⚠ " : ""}Rotten {h.rotten_days}d
        {h.stagnant_days > 0 ? ` · Stagnant ${h.stagnant_days}d` : ""}
      </span>
    );
  }
  return (
    <span
      className="pipeline-tags"
      aria-label="Opportunity health"
      data-tooltip={tooltip}
      data-tooltip-wrap="true"
    >
      <Badge tone={h.rotten ? "danger" : h.stagnant ? "warning" : ""}>
        {(h.rotten || h.stagnant) && (
          <AlertTriangle size={12} aria-label="Health alert" />
        )}
        Rotten {h.rotten_days}d · Stagnant {h.stagnant_days}d
      </Badge>
    </span>
  );
}
