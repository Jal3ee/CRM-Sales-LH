import { isoWeek } from "../shared/crm-fields";
import { OpportunityHealth } from "./opportunity-health";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams, Link } from "react-router-dom";
import {
  DndContext,
  useDraggable,
  useDroppable,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  DragOverlay,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  GripVertical,
  ArrowRight,
  Clock,
  Plus,
  Search,
  LayoutList,
  AlertTriangle,
} from "lucide-react";
import { api, post, money, date } from "./api";
import { Input, Select } from "./controls";
import {
  Button,
  Badge,
  Avatar,
  Modal,
  FormError,
  ErrorPanel,
  Skeleton,
  useToast,
  useDebounce,
} from "./ui";
import { AdvancedFilters } from "./filters";
import { ActionModal, RecordForm, useCatalog, useRefresh } from "./records";
import { getModule, type RecordItem } from "../shared/modules";
import { stageTemperature, missingBant } from "../shared/pipeline";
import { useAuth } from "./auth";
import { canWriteModule } from "../shared/permissions";
export function SlaBadge({ r }: { r: RecordItem }) {
  if (!r.sla_due_at || r.outcome !== "open") return <Badge>Stop</Badge>;
  const hours = (new Date(r.sla_due_at).getTime() - Date.now()) / 3600000;
  return (
    <Badge tone={hours < 0 ? "danger" : hours < 12 ? "warning" : "success"}>
      <Clock size={12} />
      {hours < 0
        ? `${Math.ceil(-hours)}j lewat SLA`
        : `${Math.ceil(hours)}j tersisa`}
    </Badge>
  );
}
function Card({
  r,
  onOpen,
  onMove,
  writable,
  overlay = false,
}: {
  r: RecordItem;
  onOpen: () => void;
  onMove: () => void;
  writable: boolean;
  overlay?: boolean;
}) {
  const drag = useDraggable({
    id: r.id,
    data: { record: r },
    disabled: !writable || r.outcome !== "open" || overlay,
  });
  return (
    <article
      ref={drag.setNodeRef}
      className={`pipeline-card ${drag.isDragging ? "dragging" : ""} ${overlay ? "drag-overlay" : ""}`}
    >
      <div className="pipeline-card-top">
        <span>{r.code}</span>
        {writable && r.outcome === "open" && (
          <button
            type="button"
            className="drag-handle"
            aria-label={`Geser ${r.title}`}
            {...drag.listeners}
            {...drag.attributes}
          >
            <GripVertical size={16} />
          </button>
        )}
      </div>
      <button type="button" className="pipeline-card-title" onClick={onOpen}>
        <strong>{r.company}</strong>
        <span>{r.title}</span>
      </button>
      <div className="pipeline-tags">
        <Badge
          tone={
            r.data.temperature === "Hot"
              ? "danger"
              : r.data.temperature === "Warm"
                ? "warning"
                : ""
          }
        >
          {String(r.data.temperature || "Cold")}
        </Badge>
        <SlaBadge r={r} />
      </div>
      <small className="muted">
        <OpportunityHealth record={r} compact /> · Masuk tahap{" "}
        {date(r.stage_entered_at)} /{" "}
        {isoWeek(
          new Date(r.stage_entered_at || r.created_at).toLocaleDateString(
            "en-CA",
            { timeZone: "Asia/Makassar" },
          ),
        )}
      </small>
      <p>{String(r.data.nextAction || "Belum ada tindak lanjut")}</p>
      <div className="pipeline-card-bottom">
        <strong>{money(r.amount)}</strong>
        <Avatar name={r.owner_name || "User"} small />
      </div>
      {writable && r.outcome === "open" && (
        <button type="button" className="text-button" onClick={onMove}>
          Ubah tahap <ArrowRight size={13} />
        </button>
      )}
    </article>
  );
}
function Column({
  stage,
  items,
  total,
  filters,
  onOpen,
  onMove,
  writable,
}: {
  stage: string;
  items: RecordItem[];
  total: number;
  filters: string;
  onOpen: (r: RecordItem) => void;
  onMove: (r: RecordItem) => void;
  writable: boolean;
}) {
  const drop = useDroppable({ id: stage }),
    [page, setPage] = useState(1),
    [extra, setExtra] = useState<RecordItem[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  async function more() {
    setBusy(true);
    setError(undefined);
    try {
      const params = new URLSearchParams(filters);
      params.set("status", stage);
      params.set("page", String(page + 1));
      params.set("limit", "20");
      const result = await api(`/api/v1/records/potential?${params}`);
      setExtra((v) => [...v, ...result.items]);
      setPage((v) => v + 1);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  const cards = [
    ...new Map([...items, ...extra].map((r) => [r.id, r])).values(),
  ];
  return (
    <section
      className={`pipeline-column ${drop.isOver ? "over" : ""}`}
      ref={drop.setNodeRef}
      aria-label={`Tahap ${stage}`}
    >
      <header>
        <span
          className={`stage-dot ${["Deal", "Lost Deal", "Rejected"].includes(stage) ? (stage === "Deal" ? "won" : "terminal") : ""}`}
        />
        <h2>{stage}</h2>
        <Badge>{total}</Badge>
      </header>
      <div className="pipeline-column-cards">
        {cards.map((r) => (
          <Card
            key={r.id}
            r={r}
            onOpen={() => onOpen(r)}
            onMove={() => onMove(r)}
            writable={writable}
          />
        ))}
        {!cards.length && (
          <div className="pipeline-drop-hint">
            {writable ? "Geser peluang ke sini" : "Belum ada peluang"}
          </div>
        )}
        {cards.length < total && (
          <Button variant="secondary" busy={busy} onClick={more}>
            Muat {Math.min(20, total - cards.length)} berikutnya
          </Button>
        )}
        <FormError error={error} />
      </div>
    </section>
  );
}
export function PipelineBoard({
  filters,
  onOpen,
}: {
  filters: URLSearchParams;
  onOpen: (r: RecordItem) => void;
}) {
  const { user } = useAuth(),
    toast = useToast(),
    refresh = useRefresh(),
    client = useQueryClient();
  const clean = new URLSearchParams(filters);
  clean.delete("record");
  clean.delete("page");
  const signature = clean.toString(),
    q = useQuery({
      queryKey: ["pipeline", signature],
      refetchInterval: 60_000,
      queryFn: () => api(`/api/v1/pipeline?${signature}`),
    });
  const [dragged, setDragged] = useState<RecordItem | null>(null),
    [edit, setEdit] = useState<RecordItem | null>(null),
    [move, setMove] = useState<{ record: RecordItem; stage: string } | null>(
      null,
    ),
    [terminal, setTerminal] = useState<{
      record: RecordItem;
      type: string;
    } | null>(null),
    [busy, setBusy] = useState(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 7 } }),
    useSensor(KeyboardSensor),
  );
  const writable = !!user && canWriteModule(user.role, "tracking");
  async function done() {
    setMove(null);
    setTerminal(null);
    setEdit(null);
    await refresh();
  }
  async function publishMove(previous: RecordItem, changed: RecordItem) {
    // Apply only server-confirmed data. Filtered boards are re-evaluated by the API.
    if (signature) return;
    await client.cancelQueries({
      queryKey: ["pipeline", signature],
      exact: true,
    });
    client.setQueryData(["pipeline", signature], (current: any) => {
      if (!current?.items?.some((item: RecordItem) => item.id === changed.id))
        return current;
      const counts = new Map<string, number>(
        current.counts.map((row: any) => [row.status, Number(row.n)]),
      );
      if (previous.status !== changed.status) {
        counts.set(
          previous.status,
          Math.max(0, (counts.get(previous.status) || 0) - 1),
        );
        counts.set(changed.status, (counts.get(changed.status) || 0) + 1);
      }
      return {
        ...current,
        items: current.items.map((item: RecordItem) =>
          item.id === changed.id ? { ...item, ...changed } : item,
        ),
        counts: [...counts].map(([status, n]) => ({ status, n })),
      };
    });
  }
  async function full(r: RecordItem) {
    return (await api(`/api/v1/record/${r.id}`)).record as RecordItem;
  }
  async function requestMove(r: RecordItem, stage: string, manual = false) {
    setBusy(true);
    try {
      const record = await full(r);
      if (["Deal", "Lost Deal", "Rejected"].includes(stage)) {
        if (stage === "Deal" && missingBant(record).length) {
          setMove({ record, stage });
          return;
        }
        setTerminal({
          record,
          type:
            stage === "Deal"
              ? "won"
              : stage === "Rejected"
                ? "reject"
                : "outcome",
        });
        return;
      }
      const temperature = stageTemperature(
        stage,
        String(record.data.temperature || "Cold"),
      );
      const stages: string[] = q.data?.stages || [];
      if (
        manual ||
        (["Warm", "Hot"].includes(temperature) && missingBant(record).length) ||
        stages.indexOf(stage) < stages.indexOf(record.status)
      ) {
        setMove({ record, stage });
        return;
      }
      const changed = await post(`/api/v1/record/${r.id}/stage`, {
        version: record.version,
        stage,
        temperature,
      });
      await publishMove(record, changed);
      toast(`Tahap berubah ke ${stage}.`);
      await done();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  function dragEnd(e: DragEndEvent) {
    setDragged(null);
    const r = e.active.data.current?.record as RecordItem | undefined;
    if (r && e.over && String(e.over.id) !== r.status)
      void requestMove(r, String(e.over.id));
  }
  if (q.isPending) return <Skeleton />;
  if (q.error) return <ErrorPanel error={q.error} retry={() => q.refetch()} />;
  return (
    <>
      <div className="pipeline-live" role="status">
        {busy
          ? "Menyimpan perpindahan…"
          : q.isFetching
            ? "Memperbarui board…"
            : "Geser kartu untuk memindahkan tahap. Status langsung mengikuti Potential."}
      </div>
      <DndContext
        sensors={sensors}
        onDragStart={(e) => setDragged(e.active.data.current?.record || null)}
        onDragCancel={() => setDragged(null)}
        onDragEnd={dragEnd}
        accessibility={{
          screenReaderInstructions: {
            draggable:
              "Tekan spasi untuk mengangkat kartu, panah untuk memindahkan, dan spasi untuk meletakkan. Gunakan tombol Ubah tahap untuk pilihan tahap langsung.",
          },
        }}
      >
        <div className="pipeline-board">
          {q.data.stages.map((stage: string) => (
            <Column
              key={`${signature}:${stage}:${q.dataUpdatedAt}`}
              stage={stage}
              items={q.data.items.filter((r: RecordItem) => r.status === stage)}
              total={q.data.counts.find((c: any) => c.status === stage)?.n || 0}
              filters={signature}
              onOpen={onOpen}
              onMove={(r) => requestMove(r, r.status, true)}
              writable={writable && !busy}
            />
          ))}
        </div>
        <DragOverlay>
          {dragged ? (
            <Card
              r={dragged}
              onOpen={() => {}}
              onMove={() => {}}
              writable={false}
              overlay
            />
          ) : null}
        </DragOverlay>
      </DndContext>
      {move && (
        <MoveModal
          r={move.record}
          initial={move.stage}
          stages={q.data.stages}
          onClose={() => setMove(null)}
          onEdit={() => {
            setEdit(move.record);
            setMove(null);
          }}
          complete={async (record, stage) => {
            setMove(null);
            if (["Deal", "Lost Deal", "Rejected"].includes(stage))
              setTerminal({
                record,
                type:
                  stage === "Deal"
                    ? "won"
                    : stage === "Rejected"
                      ? "reject"
                      : "outcome",
              });
            else {
              await publishMove(move.record, record);
              await done();
            }
          }}
        />
      )}
      {terminal && (
        <ActionModal
          r={terminal.record}
          action={{
            type: terminal.type === "reject" ? "outcome" : terminal.type,
            initialOutcome: terminal.type === "reject" ? "rejected" : "lost",
          }}
          close={() => setTerminal(null)}
          complete={done}
        />
      )}
      {edit && (
        <RecordForm
          module={getModule("potential")!}
          record={edit}
          onClose={done}
        />
      )}
    </>
  );
}
function MoveModal({
  r,
  initial,
  stages,
  onClose,
  onEdit,
  complete,
}: {
  r: RecordItem;
  initial: string;
  stages: string[];
  onClose: () => void;
  onEdit: () => void;
  complete: (r: RecordItem, stage: string) => void;
}) {
  const [stage, setStage] = useState(initial),
    [temperature, setTemperature] = useState(
      stageTemperature(initial, String(r.data.temperature || "Cold")),
    ),
    [reason, setReason] = useState(""),
    [values, setValues] = useState({
      amount: r.amount || "",
      authority: String(r.data.authority || ""),
      needs: String(r.data.needs || ""),
      timeline: String(r.data.timeline || ""),
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      let record = r;
      if (
        stage === "Deal" &&
        missingBant({ amount: values.amount, data: values }).length === 0
      )
        record = await api(`/api/v1/record/${r.id}`, {
          method: "PATCH",
          body: JSON.stringify({ version: r.version, ...values }),
        });
      if (stage === "Deal") {
        const missing = missingBant(record);
        if (missing.length)
          throw new Error(`Lengkapi ${missing.join(", ")} sebelum Deal.`);
        complete(record, stage);
        return;
      }
      if (["Lost Deal", "Rejected"].includes(stage)) {
        complete(record, stage);
        return;
      }
      const changed = await post(`/api/v1/record/${r.id}/stage`, {
        version: record.version,
        stage,
        temperature,
        reason,
        bant: values,
      });
      complete(changed, stage);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      wide
      title="Perpindahan tahap & kualifikasi"
      description={`${r.code} · ${r.company}`}
      onClose={onClose}
    >
      <form noValidate className="action-form" onSubmit={save}>
        <FormError error={error} />
        <div className="stage-intensity-grid">
          <label>
            Tahap
            <Select
              aria-label="Tahap tujuan"
              required
              value={stage}
              onChange={(e) => {
                setStage(e.target.value);
                setTemperature(stageTemperature(e.target.value, temperature));
              }}
            >
              {stages.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </label>
          <label>
            Intensity *
            <Select
              aria-label="Intensity tujuan"
              required
              value={temperature}
              onChange={(e) => setTemperature(e.target.value)}
            >
              {["Cold", "Warm", "Hot"].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          </label>
        </div>
        <div className="callout">
          <AlertTriangle size={17} />
          <div>
            <strong>BANT wajib untuk Warm/Hot dan Deal.</strong>
            <p>
              Budget berupa angka terverifikasi; Authority, Needs dan Timeline
              harus jelas.
            </p>
          </div>
        </div>
        <div className="form-grid">
          {[
            ["amount", "Budget (Rp)"],
            ["authority", "Authority"],
            ["needs", "Needs"],
            ["timeline", "Timeline"],
          ].map(([k, l]) => (
            <label key={k}>
              {l}
              <Input
                aria-label={`BANT ${l}`}
                inputMode={k === "amount" ? "decimal" : undefined}
                value={values[k as keyof typeof values]}
                onChange={(e) =>
                  setValues((v) => ({ ...v, [k]: e.target.value }))
                }
              />
            </label>
          ))}
        </div>
        <label>
          Alasan / konteks perpindahan
          <textarea
            aria-label="Alasan perpindahan"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Wajib jika kembali ke tahap sebelumnya."
          />
        </label>
        <div className="dialog-footer">
          <Button variant="secondary" type="button" onClick={onEdit}>
            Edit Potential
          </Button>
          <Button busy={busy} type="submit">
            {stage === "Deal"
              ? "Lanjut persetujuan Deal"
              : "Simpan perpindahan"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export function PipelinePage() {
  const [params, setParams] = useSearchParams(),
    [search, setSearch] = useState(params.get("q") || ""),
    term = useDebounce(search);
  const effective = new URLSearchParams(params);
  if (term) effective.set("q", term);
  else effective.delete("q");
  effective.delete("page");
  effective.delete("record");
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">PIPELINE AKTIF</span>
          <h1>Leads Tracking</h1>
          <p>
            Pantau stage, intensity, aktivitas, dan usia peluang dalam satu
            tempat.
          </p>
        </div>
        <Link className="button secondary" to="/potential">
          <LayoutList size={16} />
          Tabel Potential
        </Link>
      </div>
      <div className="pipeline-toolbar">
        <div className="search-field">
          <Search size={17} />
          <Input
            aria-label="Cari peluang di kanban"
            value={search}
            placeholder="Cari perusahaan, proyek, atau kode…"
            onChange={(e) => {
              setSearch(e.target.value);
              setParams(
                (p) => {
                  e.target.value ? p.set("q", e.target.value) : p.delete("q");
                  return p;
                },
                { replace: true },
              );
            }}
          />
        </div>
      </div>
      <AdvancedFilters
        module="tracking"
        values={params}
        onApply={(patch) =>
          setParams((p) => {
            for (const [k, v] of Object.entries(patch))
              v ? p.set(k, v) : p.delete(k);
            p.delete("page");
            return p;
          })
        }
      />
      <PipelineBoard
        filters={effective}
        onOpen={(r) =>
          setParams((p) => {
            p.set("record", r.id);
            return p;
          })
        }
      />
    </div>
  );
}
