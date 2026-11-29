import { useInfiniteQuery } from "@tanstack/react-query";
import { api, date } from "./api";
import { Badge, Button, StatusBadge, Skeleton, ErrorPanel } from "./ui";
import { isoWeek } from "../shared/crm-fields";

const SOURCE_LABELS: Record<string, string> = {
  "record.create": "Dibuat baru",
  "record.edit": "Edit formulir",
  "tracking.kanban": "Papan Pipeline / Ubah tahap",
  "tracking.activity": "Aktivitas Leads Tracking",
  "project.handover": "Handover CL",
  "record.archive": "Diarsipkan",
  "record.restore": "Dipulihkan",
  "excel.import": "Impor Excel",
  system: "Sistem",
};

function formatDuration(seconds: number | null) {
  if (seconds === null || seconds === undefined) return null;
  if (seconds < 60) return `${seconds} detik`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} menit`;
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  if (hours < 24)
    return remMinutes > 0 ? `${hours} jam ${remMinutes} menit` : `${hours} jam`;
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days} hari ${remHours} jam` : `${days} hari`;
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
      <p className="muted small">
        Log riwayat setiap perubahan status/tahap, intensity, dan PIC sejak
        peluang dibuat. Waktu tercatat otomatis dari server.
      </p>
      {q.data?.pages
        .flatMap((p) => p.items)
        .map((h: any) => (
          <article key={h.id} className="stage-history-item">
            <div className="stage-history-head">
              <strong>
                {h.from_stage || "Masuk pipeline"} → {h.to_stage}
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
              Oleh <strong>{h.actor_name || "Sistem"}</strong> melalui{" "}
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
                Status: {h.to_outcome}
              </Badge>
            </div>
            {h.from_owner !== h.to_owner && (
              <p className="stage-history-owner">
                PIC berpindah: <strong>{h.from_owner_name || "—"}</strong> →{" "}
                <strong>{h.to_owner_name || "—"}</strong>
              </p>
            )}
            {h.reason && (
              <p className="stage-history-reason">Catatan: “{h.reason}”</p>
            )}
            {h.elapsed_seconds !== null && (
              <small className="muted">
                Durasi di tahap sebelumnya:{" "}
                <strong>{formatDuration(h.elapsed_seconds)}</strong> · Target
                SLA tahap sebelumnya {h.previous_sla_hours ?? "—"} jam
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
          Muat riwayat sebelumnya
        </Button>
      )}
    </div>
  );
}
