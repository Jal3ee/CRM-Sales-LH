import { Badge } from "./ui";
import { AlertTriangle } from "lucide-react";
import type { RecordItem } from "../shared/modules";
export function OpportunityHealth({ record: r }: { record: RecordItem }) {
  const h = r.health;
  if (!h) return null;
  return (
    <div className="pipeline-tags" aria-label="Kesehatan peluang">
      <span
        title={`Hari di stage yang sama. Ambang peringatan ${h.stagnant_threshold} hari.`}
      >
        <Badge tone={h.stagnant ? "warning" : ""}>
          {h.stagnant && (
            <AlertTriangle size={12} aria-label="Melewati ambang stagnant" />
          )}
          Stagnant {h.stagnant_days} hari
        </Badge>
      </span>
      <span
        title={`Hari tanpa aktivitas client tercatat. Terakhir: ${new Date(h.last_activity_at).toLocaleString("id-ID", { timeZone: "Asia/Makassar" })}. Ambang ${h.rotten_threshold} hari. Edit data tidak mereset hitungan.`}
      >
        <Badge tone={h.rotten ? "danger" : ""}>
          {h.rotten && (
            <AlertTriangle size={12} aria-label="Melewati ambang rotten" />
          )}
          Rotten {h.rotten_days} hari
        </Badge>
      </span>
    </div>
  );
}
