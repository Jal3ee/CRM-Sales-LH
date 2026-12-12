import {
  isoWeek,
  shiftIsoWeek,
  formatIsoWeekRange,
} from "../shared/crm-fields";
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
  Search,
  LayoutList,
  Kanban,
  Activity,
  ArrowUpRight,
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
  if (!r.sla_due_at || r.outcome !== "open") return <Badge>Closed</Badge>;
  const hours = (new Date(r.sla_due_at).getTime() - Date.now()) / 3600000;
  return (
    <Badge tone={hours < 0 ? "danger" : hours < 12 ? "warning" : "success"}>
      <Clock size={12} />
      {hours < 0
        ? `${Math.ceil(-hours)}h overdue`
        : `${Math.ceil(hours)}h left`}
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
            aria-label={`Drag ${r.title}`}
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
        <OpportunityHealth record={r} compact /> · Entered{" "}
        {date(r.stage_entered_at)} /{" "}
        {isoWeek(
          new Date(r.stage_entered_at || r.created_at).toLocaleDateString(
            "en-CA",
            { timeZone: "Asia/Makassar" },
          ),
        )}
      </small>
      <p>{String(r.data.nextAction || "No next action")}</p>
      <div className="pipeline-card-bottom">
        <strong>{money(r.amount)}</strong>
        <Avatar name={r.owner_name || "User"} small />
      </div>
      {writable && r.outcome === "open" && (
        <button type="button" className="text-button" onClick={onMove}>
          Move stage <ArrowRight size={13} />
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
      aria-label={`Stage ${stage}`}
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
            {writable ? "Drop opportunities here" : "No opportunities"}
          </div>
        )}
        {cards.length < total && (
          <Button variant="secondary" busy={busy} onClick={more}>
            Load {Math.min(20, total - cards.length)} more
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
      toast(`Moved to ${stage}.`);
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
      {(busy || q.isFetching) && (
        <div className="pipeline-live" role="status">
          {busy ? "Saving…" : "Refreshing…"}
        </div>
      )}
      <DndContext
        sensors={sensors}
        onDragStart={(e) => setDragged(e.active.data.current?.record || null)}
        onDragCancel={() => setDragged(null)}
        onDragEnd={dragEnd}
        accessibility={{
          screenReaderInstructions: {
            draggable:
              "Press space to pick up, arrow keys to move, and space to drop. Or use Move stage.",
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
          throw new Error(
            `Complete ${missing.join(", ")} before moving to Deal.`,
          );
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
      title="Move Stage"
      description={`${r.code} · ${r.company}`}
      onClose={onClose}
    >
      <form noValidate className="action-form" onSubmit={save}>
        <FormError error={error} />
        <div className="stage-intensity-grid">
          <label>
            Stage
            <Select
              aria-label="Target stage"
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
              aria-label="Target intensity"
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
        <div className="form-grid">
          {[
            ["amount", "Budget (Rp)"],
            ["authority", "Authority"],
            ["needs", "Needs"],
            ["timeline", "Timeline"],
          ].map(([k, l]) => {
            const bantRequired =
              ["Warm", "Hot"].includes(temperature) || stage === "Deal";
            return (
              <label key={k}>
                {l}
                {bantRequired && <span className="required"> *</span>}
                <Input
                  aria-label={`BANT ${l}`}
                  inputMode={k === "amount" ? "decimal" : undefined}
                  value={values[k as keyof typeof values]}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, [k]: e.target.value }))
                  }
                />
              </label>
            );
          })}
        </div>
        <label>
          Reason / Notes
          {stages.indexOf(stage) < stages.indexOf(r.status) && (
            <span className="required"> *</span>
          )}
          <textarea
            aria-label="Move reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={
              stages.indexOf(stage) < stages.indexOf(r.status)
                ? "Required when moving backward"
                : "Optional stage update notes"
            }
          />
        </label>
        <div className="dialog-footer">
          <Button variant="secondary" type="button" onClick={onEdit}>
            Edit Potential
          </Button>
          <Button busy={busy} type="submit">
            {stage === "Deal" ? "Continue to Deal" : "Save"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
function toMakassarDate(value?: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return String(value).slice(0, 10);
  return d.toLocaleDateString("en-CA", { timeZone: "Asia/Makassar" });
}
function formatElapsed(seconds: number | null | undefined) {
  if (seconds === null || seconds === undefined) return null;
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs < 24) return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
  const days = Math.floor(hrs / 24);
  const remH = hrs % 24;
  return remH > 0 ? `${days}d ${remH}h` : `${days}d`;
}
function MovementView({
  filters,
  onOpen,
}: {
  filters: URLSearchParams;
  onOpen: (r: RecordItem) => void;
}) {
  const [activity, setActivity] = useState<"all" | "active" | "inactive">(
    "all",
  );
  const [selectedId, setSelectedId] = useState<string>("");
  const effective = new URLSearchParams(filters);
  effective.set("activity", activity);
  const signature = effective.toString();
  const q = useQuery({
    queryKey: ["pipeline-movement", signature],
    queryFn: () => api(`/api/v1/pipeline/movement?${signature}`),
  });

  if (q.isPending) return <Skeleton rows={6} />;
  if (q.error) return <ErrorPanel error={q.error} retry={() => q.refetch()} />;

  const items: RecordItem[] = q.data?.items || [];
  const historyByRecord: Record<string, any[]> =
    q.data?.historyByRecord || {};

  const currentWeek = isoWeek(toMakassarDate(new Date().toISOString()));
  let minWeek = shiftIsoWeek(currentWeek, -7);
  for (const r of items) {
    const w = isoWeek(toMakassarDate(r.entered_at || r.created_at));
    if (w !== "—" && w < minWeek) minWeek = w;
  }
  const allWeeks: string[] = [];
  let cursor = minWeek;
  for (let i = 0; i < 60; i++) {
    allWeeks.push(cursor);
    if (cursor >= currentWeek) break;
    cursor = shiftIsoWeek(cursor, 1);
  }
  const weeks = allWeeks.slice(-10);

  const selectedRecord =
    items.find((r) => r.id === selectedId) || items[0] || null;
  const selectedHistory: any[] = selectedRecord
    ? historyByRecord[selectedRecord.id] || []
    : [];

  return (
    <div className="movement-view">
      <div className="movement-toolbar">
        <div className="inline-actions" style={{ gap: 6, flexWrap: "wrap" }}>
          {(
            [
              ["all", "All Potentials"],
              ["active", "Active Only"],
              ["inactive", "Inactive Only"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`button small ${activity === key ? "" : "secondary"}`}
              onClick={() => setActivity(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="muted small">
          Showing {items.length} potentials · Weekly combined Stage & Intensity
        </span>
      </div>

      {items.length === 0 ? (
        <section className="panel">
          <p className="muted">No potentials match the selected filter.</p>
        </section>
      ) : (
        <>
          <section className="table-panel">
            <div className="section-heading">
              <div>
                <span className="section-kicker">WEEKLY MATRIX</span>
                <h2>Stage & Intensity Movement (Weekly)</h2>
              </div>
              <Badge>{weeks.length} weeks</Badge>
            </div>
            <div className="table-scroll">
              <table className="data-table movement-table">
                <thead>
                  <tr>
                    <th>Lead / Potential</th>
                    <th>Status</th>
                    {weeks.map((wk) => (
                      <th key={wk} className="movement-week-head">
                        <strong>{wk}</strong>
                        <small>{formatIsoWeekRange(wk)}</small>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {items.map((r) => {
                    const hist = historyByRecord[r.id] || [];
                    const entryWeek = isoWeek(
                      toMakassarDate(r.entered_at || r.created_at),
                    );
                    const isClosed = r.outcome !== "open";
                    const closedWeek = isClosed
                      ? isoWeek(
                          toMakassarDate(
                            r.closed_at ||
                              r.lost_at ||
                              r.rejected_at ||
                              r.updated_at,
                          ),
                        )
                      : null;
                    const firstH = hist[0];
                    const initStage = firstH?.from_stage || r.status;
                    const initTemp =
                      firstH?.from_temperature ||
                      String(r.data?.temperature || "Cold");
                    const isSelected = selectedRecord?.id === r.id;

                    return (
                      <tr
                        key={r.id}
                        className={isSelected ? "movement-row-selected" : ""}
                        onClick={() => setSelectedId(r.id)}
                      >
                        <td>
                          <div className="movement-lead-cell">
                            <strong>{r.company}</strong>
                            <small className="muted">
                              {r.code} · {r.title} · {r.owner_name}
                            </small>
                          </div>
                        </td>
                        <td>
                          <Badge
                            tone={
                              r.outcome === "open"
                                ? "success"
                                : r.outcome === "won"
                                  ? "info"
                                  : "danger"
                            }
                          >
                            {r.outcome === "open" ? "Active" : r.outcome}
                          </Badge>
                        </td>
                        {weeks.map((wk) => {
                          if (entryWeek !== "—" && wk < entryWeek) {
                            return (
                              <td key={wk} className="movement-cell empty">
                                —
                              </td>
                            );
                          }
                          if (closedWeek && closedWeek !== "—" && wk > closedWeek) {
                            return (
                              <td key={wk} className="movement-cell stopped">
                                ·
                              </td>
                            );
                          }
                          const upToWeek = hist.filter(
                            (h) => isoWeek(toMakassarDate(h.occurred_at)) <= wk,
                          );
                          const inWeek = hist.filter(
                            (h) => isoWeek(toMakassarDate(h.occurred_at)) === wk,
                          );
                          const last = upToWeek[upToWeek.length - 1];
                          const stage = last ? last.to_stage : initStage;
                          const temp = last
                            ? last.to_temperature || "Cold"
                            : initTemp;
                          const outcomeAtWeek = last
                            ? last.to_outcome
                            : closedWeek === wk
                              ? r.outcome
                              : "open";
                          const tone =
                            outcomeAtWeek === "won"
                              ? "won"
                              : ["lost", "rejected", "transferred"].includes(
                                    outcomeAtWeek,
                                  )
                                ? "closed"
                                : temp === "Hot"
                                  ? "hot"
                                  : temp === "Warm"
                                    ? "warm"
                                    : "cold";
                          return (
                            <td key={wk} className="movement-cell">
                              <span
                                className={`movement-pill tone-${tone}`}
                                data-tooltip={
                                  inWeek.length > 0
                                    ? `${inWeek.length} update(s) in ${wk}`
                                    : `${stage} · ${temp}`
                                }
                              >
                                {outcomeAtWeek !== "open"
                                  ? `${stage} (${outcomeAtWeek})`
                                  : `${stage} · ${temp}`}
                                {inWeek.length > 1 && (
                                  <em className="movement-count">
                                    ×{inWeek.length}
                                  </em>
                                )}
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {selectedRecord && (
            <section className="panel" style={{ marginTop: 18 }}>
              <div className="section-heading" style={{ gap: 12, flexWrap: "wrap" }}>
                <div>
                  <span className="section-kicker">EXACT DATE TIMELINE</span>
                  <h2>
                    {selectedRecord.company} · {selectedRecord.title}
                  </h2>
                  <small className="muted">
                    {selectedRecord.code} · Current: {selectedRecord.status} (
                    {String(selectedRecord.data?.temperature || "Cold")}) ·{" "}
                    {selectedRecord.outcome === "open"
                      ? "Active"
                      : `Closed (${selectedRecord.outcome})`}
                  </small>
                </div>
                <div className="inline-actions" style={{ gap: 8, flexWrap: "wrap" }}>
                  <Select
                    aria-label="Select lead for exact history"
                    value={selectedRecord.id}
                    onChange={(e) => setSelectedId(e.target.value)}
                  >
                    {items.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.code} · {r.company} ({r.status})
                      </option>
                    ))}
                  </Select>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => onOpen(selectedRecord)}
                  >
                    Open Detail <ArrowUpRight size={14} />
                  </Button>
                </div>
              </div>

              <div className="movement-timeline">
                <div className="movement-timeline-item">
                  <span className="movement-dot" />
                  <div>
                    <div className="movement-timeline-head">
                      <strong>Entered Potential</strong>
                      <span className="muted small">
                        {date(
                          selectedRecord.entered_at || selectedRecord.created_at,
                          true,
                        )}{" "}
                        ·{" "}
                        {isoWeek(
                          toMakassarDate(
                            selectedRecord.entered_at ||
                              selectedRecord.created_at,
                          ),
                        )}
                      </span>
                    </div>
                    <small className="muted">
                      Owner: {selectedRecord.owner_name}
                    </small>
                  </div>
                </div>
                {selectedHistory.length === 0 ? (
                  <p className="muted small" style={{ margin: "8px 0 0 20px" }}>
                    No stage or intensity changes recorded yet.
                  </p>
                ) : (
                  selectedHistory.map((h) => {
                    const dur = formatElapsed(h.elapsed_seconds);
                    return (
                      <div className="movement-timeline-item" key={h.id}>
                        <span className="movement-dot active" />
                        <div>
                          <div className="movement-timeline-head">
                            <strong>
                              {h.from_stage || "Initial"} (
                              {h.from_temperature || "—"}) → {h.to_stage} (
                              {h.to_temperature || "—"})
                            </strong>
                            <span className="muted small">
                              {date(h.occurred_at, true)} ·{" "}
                              {isoWeek(toMakassarDate(h.occurred_at))}
                              {dur ? ` · ${dur} in previous stage` : ""}
                            </span>
                          </div>
                          <small className="muted">
                            By {h.actor_name || "System"}
                            {h.to_outcome && h.to_outcome !== "open"
                              ? ` · Outcome: ${h.to_outcome}`
                              : ""}
                            {h.reason ? ` · "${h.reason}"` : ""}
                          </small>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
export function PipelinePage() {
  const [params, setParams] = useSearchParams(),
    [search, setSearch] = useState(params.get("q") || ""),
    term = useDebounce(search);
  const viewMode = params.get("view") === "movement" ? "movement" : "board";
  const effective = new URLSearchParams(params);
  if (term) effective.set("q", term);
  else effective.delete("q");
  effective.delete("page");
  effective.delete("record");
  effective.delete("view");
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">PIPELINE</span>
          <h1>Leads Tracking</h1>
        </div>
        <div className="inline-actions" style={{ gap: 8, flexWrap: "wrap" }}>
          <div className="view-toggle" role="group" aria-label="Tracking view">
            <button
              type="button"
              className={viewMode === "board" ? "active" : ""}
              onClick={() =>
                setParams((p) => {
                  p.delete("view");
                  return p;
                })
              }
            >
              <Kanban size={15} /> Board
            </button>
            <button
              type="button"
              className={viewMode === "movement" ? "active" : ""}
              onClick={() =>
                setParams((p) => {
                  p.set("view", "movement");
                  return p;
                })
              }
            >
              <Activity size={15} /> Stage & Intensity Movement
            </button>
          </div>
          <Link className="button secondary" to="/potential">
            <LayoutList size={16} />
            Potential Table
          </Link>
        </div>
      </div>
      <div className="pipeline-toolbar">
        <div className="search-field">
          <Search size={17} />
          <Input
            aria-label="Search board"
            value={search}
            placeholder="Search company, project, or code…"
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
      {viewMode === "movement" ? (
        <MovementView
          filters={effective}
          onOpen={(r) =>
            setParams((p) => {
              p.set("record", r.id);
              return p;
            })
          }
        />
      ) : (
        <PipelineBoard
          filters={effective}
          onOpen={(r) =>
            setParams((p) => {
              p.set("record", r.id);
              return p;
            })
          }
        />
      )}
    </div>
  );
}
