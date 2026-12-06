import { useInfiniteQuery } from "@tanstack/react-query";
import { api, date } from "./api";
import { Badge, Button, StatusBadge, Skeleton, ErrorPanel } from "./ui";
import { isoWeek } from "../shared/crm-fields";

const SOURCE_LABELS: Record<string, string> = {
  "record.create": "Created",
  "record.edit": "Form edit",
  "tracking.kanban": "Pipeline board",
  "tracking.activity": "Tracking activity",
  "project.handover": "Handover",
  "record.archive": "Archived",
  "record.restore": "Restored",
  "excel.import": "Excel import",
  system: "System",
};

function formatDuration(seconds: number | null) {
  if (seconds === null || seconds === undefined) return null;
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  if (hours < 24)
    return remMinutes > 0 ? `${hours}h ${remMinutes}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days}d ${remHours}h` : `${days}d`;
}

export function StageHistory({ id, version }: { id: string; version: number }) {
  const q = useInfiniteQuery({
    queryKey: ["stage-history", id, version],
    initialPageParam: "",
    queryFn: ({ pageParam }) =>
      api(
        `/api/v1/projects/${id}/history?${new URLSearchParams({ cursor: pageParam })}`,
      ),
    getNextPageParam: (last) => last.nextCursor || undefined,
  });
  if (q.isPending) return <Skeleton />;
  if (q.error && !q.data)
    return <ErrorPanel error={q.error} retry={() => q.refetch()} />;
  return (
    <div className="stage-history-list">
      {q.data?.pages
        .flatMap((p) => p.items)
        .map((h: any) => (
          <article key={h.id} className="stage-history-item">
            <div className="stage-history-head">
              <strong>
                {h.from_stage || "Entered"} → {h.to_stage}
              </strong>
              <span className="muted small">
                {date(h.occurred_at, true)} ·{" "}
                {isoWeek(
                  new Date(h.occurred_at).toLocaleDateString("en-CA", {
                    timeZone: "Asia/Makassar",
                  }),
                )}
              </span>
            </div>
            <p className="stage-history-actor">
              By <strong>{h.actor_name || "System"}</strong> via{" "}
              <span>{SOURCE_LABELS[h.source] || h.source}</span>
              <span className="sr-only"> ({h.source})</span>
            </p>
            <div className="pipeline-tags">
              <StatusBadge status={h.to_stage} />
              <Badge
                tone={
                  h.to_temperature === "Hot"
                    ? "danger"
                    : h.to_temperature === "Warm"
                      ? "warning"
                      : ""
                }
              >
                Intensity: {h.from_temperature || "—"} → {h.to_temperature}
              </Badge>
              <Badge
                tone={
                  h.to_outcome === "won"
                    ? "success"
                    : ["lost", "rejected"].includes(h.to_outcome)
                      ? "danger"
                      : ""
                }
              >
                Outcome: {h.to_outcome}
              </Badge>
            </div>
            {h.from_owner !== h.to_owner && (
              <p className="stage-history-owner">
                Owner: <strong>{h.from_owner_name || "—"}</strong> →{" "}
                <strong>{h.to_owner_name || "—"}</strong>
              </p>
            )}
            {h.reason && (
              <p className="stage-history-reason">Note: “{h.reason}”</p>
            )}
            {h.elapsed_seconds !== null && (
              <small className="muted">
                Time in prior stage:{" "}
                <strong>{formatDuration(h.elapsed_seconds)}</strong> · SLA{" "}
                {h.previous_sla_hours ?? "—"}h
              </small>
            )}
          </article>
        ))}
      {q.error && (
        <ErrorPanel error={q.error} retry={() => q.fetchNextPage()} />
      )}{" "}
      {q.hasNextPage && (
        <Button
          variant="secondary"
          busy={q.isFetchingNextPage}
          onClick={() => q.fetchNextPage()}
        >
          Load older history
        </Button>
      )}
    </div>
  );
}
