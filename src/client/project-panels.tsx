import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, post, upload, date } from "./api";
import { Input, Select } from "./controls";
import {
  Button,
  Badge,
  Modal,
  FormError,
  useToast,
  EmptyState,
  useConfirm,
} from "./ui";
import { useCatalog, useRefresh } from "./records";
import { useAuth } from "./auth";
import {
  MEETING_TYPES,
  HANDOVER_STATUSES,
  isoWeek,
} from "../shared/crm-fields";
import type { RecordItem } from "../shared/modules";
import { canAdmin } from "../shared/permissions";

const localTime = (value: string, zone: string) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(value))
      .map((p) => [p.type, p.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};
const offsets: Record<string, string> = {
  "Asia/Jakarta": "+07:00",
  "Asia/Makassar": "+08:00",
  "Asia/Jayapura": "+09:00",
  UTC: "+00:00",
};
export function EntryStamp({
  record: r,
}: {
  record?: RecordItem;
  kind?: string;
}) {
  if (!r) return null;
  return (
    <div className="record-facts">
      <span>
        {r.type === "potential"
          ? "ID Project"
          : r.type === "leads"
            ? "Company ID"
            : "ID"}
        <strong>{r.code}</strong>
      </span>
      <span>
        Data masuk<strong>{date(r.entered_at, true)}</strong>
      </span>
      <span>
        Minggu
        <strong>
          {r.entered_week ? `${r.entered_week_year}-${r.entered_week}` : "\u2014"}
        </strong>
      </span>
    </div>
  );
}
export function CalendarIntegration() {
  const status = useQuery({
    queryKey: ["calendar-status"],
    queryFn: () => api("/api/v1/calendar/status"),
  }),
    toast = useToast(),
    { user } = useAuth();
  const [busy, setBusy] = useState(false);
  return (
    <section className="panel calendar-integration">
      <div className="section-heading">
        <h3>Google Calendar</h3>
        <Badge tone={status.data?.connected ? "success" : "warning"}>
          {status.data?.connected ? "Terhubung" : "Belum terhubung"}
        </Badge>
      </div>
      <p>
        Meeting disimpan di CRM dan dapat disinkronkan ke kalender utama akun
        Google workspace yang dihubungkan. Izin Calendar terpisah dari Drive.
      </p>
      {status.error && <FormError error={status.error} />}
      <p className="muted small">
        Aktifkan Google Calendar API dan daftarkan Authorized redirect URI
        berikut pada OAuth client:
      </p>
      <code className="integration-uri">
        {status.data?.redirectUri || "Memuat..."}
      </code>
      {user && canAdmin(user.role) && (
        <Button
          variant="secondary"
          busy={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await api("/api/v1/calendar/connect");
              window.location.assign(r.url);
            } catch (e) {
              toast((e as Error).message, true);
              setBusy(false);
            }
          }}
        >
          {status.data?.connected
            ? "Hubungkan ulang Calendar"
            : "Hubungkan Google Calendar"}
        </Button>
      )}
    </section>
  );
}
export function MeetingPanel({
  record: r,
  items,
  writable,
}: {
  record: RecordItem;
  items: any[];
  writable: boolean;
}) {
  const [editing, setEditing] = useState<any>(undefined),
    [initialPurpose, setInitialPurpose] = useState("Initial Meeting"),
    [busy, setBusy] = useState<string | null>(null),
    [error, setError] = useState<unknown>();
  const refresh = useRefresh(),
    toast = useToast(),
    confirm = useConfirm();
  const calendar = useQuery({
    queryKey: ["calendar-status"],
    queryFn: () => api("/api/v1/calendar/status"),
  });
  async function sync(m: any) {
    const invites =
      m.attendees.length > 0 &&
      (await confirm({
        title: "Kirim undangan meeting?",
        message: `Sinkronkan ${m.title} dan kirim undangan Google Calendar kepada ${m.attendees.length} peserta?`,
        confirmLabel: "Sinkronkan & undang",
      }));
    if (m.attendees.length && !invites) return;
    setBusy(m.id);
    setError(undefined);
    try {
      await post(`/api/v1/projects/${r.id}/meetings/${m.id}/sync`, {
        version: m.version,
        sendInvites: !!invites,
      });
      toast("Meeting tersinkron ke Google Calendar.");
    } catch (e) {
      setError(e);
    } finally {
      refresh();
      setBusy(null);
    }
  }
  async function quickStatus(m: any, status: "Completed" | "Cancelled") {
    setBusy(m.id);
    setError(undefined);
    try {
      await api(`/api/v1/projects/${r.id}/meetings/${m.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          purpose: m.purpose,
          title: m.title,
          clientName: m.client_name,
          startsAt: m.starts_at,
          endsAt: m.ends_at,
          timezone: m.timezone,
          location: m.location || "",
          notes: m.notes || "",
          attendees: (m.attendees || []).map((a: any) => ({ email: a.email })),
          status,
          version: m.version,
        }),
      });
      await refresh();
      toast(
        status === "Completed"
          ? "Meeting ditandai selesai & tercatat di data proyek."
          : "Meeting dibatalkan.",
      );
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className="workspace-section">
      <div className="section-heading">
        <div>
          <h3>Meeting client (Initial Meet & Nego Meet)</h3>
          <p className="muted small">
            Setiap set up meeting otomatis mencatat tanggal, jam, PIC, lokasi,
            dan catatan evaluasi ke data Potential & tindak lanjut.
          </p>
        </div>
        {writable && (
          <div className="inline-actions">
            <Button
              variant="secondary"
              onClick={() => {
                setInitialPurpose("Initial Meeting");
                setEditing(null);
              }}
            >
              + Set Initial Meet
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setInitialPurpose("Negotiation Meeting");
                setEditing(null);
              }}
            >
              + Set Nego Meet
            </Button>
            <Button
              onClick={() => {
                setInitialPurpose("Follow-up");
                setEditing(null);
              }}
            >
              Tambah meeting
            </Button>
          </div>
        )}
      </div>
      {!calendar.data?.connected && (
        <div className="callout">
          <div>
            <strong>Google Calendar belum terhubung</strong>
            <p>
              Meeting tetap dapat dicatat. Lead / Analyst / Manager
              menghubungkan Calendar dari Pengaturan → Integrasi, lalu
              sinkronkan dari sini.
            </p>
          </div>
        </div>
      )}
      <FormError error={error} />
      {!items.length && (
        <EmptyState description="Belum ada meeting. Gunakan tombol + Set Initial Meet atau + Set Nego Meet di atas untuk mencatat jadwal dalam 1 klik." />
      )}
      <div className="workspace-list">
        {items.map((m) => (
          <article className="workspace-item" key={m.id}>
            <div className="section-heading">
              <div>
                <Badge
                  tone={
                    m.purpose === "Initial Meeting"
                      ? "warning"
                      : m.purpose === "Negotiation Meeting"
                        ? "success"
                        : ""
                  }
                >
                  {m.purpose}
                </Badge>
                <h4>{m.title}</h4>
                <p>PIC Klien: {m.client_name}</p>
              </div>
              <Badge
                tone={
                  m.status === "Completed"
                    ? "success"
                    : m.status === "Cancelled"
                      ? "danger"
                      : ""
                }
              >
                {m.status}
              </Badge>
            </div>
            <dl className="compact-data">
              <div>
                <dt>Mulai</dt>
                <dd>
                  {date(m.starts_at, true)} · {m.timezone}
                </dd>
              </div>
              <div>
                <dt>Selesai</dt>
                <dd>{date(m.ends_at, true)}</dd>
              </div>
              <div>
                <dt>Calendar</dt>
                <dd>
                  {m.calendar_state === "synced"
                    ? "Tersinkron"
                    : m.calendar_state === "error"
                      ? "Gagal sinkron · dapat dicoba lagi"
                      : "Tercatat di CRM"}
                </dd>
              </div>
              {m.location && (
                <div>
                  <dt>Lokasi / tautan</dt>
                  <dd>{m.location}</dd>
                </div>
              )}
              {m.completed_at && (
                <div>
                  <dt>Dicatat selesai</dt>
                  <dd>{date(m.completed_at, true)}</dd>
                </div>
              )}
            </dl>
            {m.notes && (
              <div className="meeting-notes-box">
                <small className="muted">Catatan & Hasil Meeting:</small>
                <p className="preserve-lines">{m.notes}</p>
              </div>
            )}
            {m.attendees?.length > 0 && (
              <p className="muted small">
                Peserta:{" "}
                {m.attendees
                  .map((a: any) =>
                    a.displayName ? `${a.displayName} (${a.email})` : a.email,
                  )
                  .join(", ")}
              </p>
            )}
            <div className="inline-actions">
              {writable && (
                <>
                  {m.status === "Scheduled" && (
                    <Button
                      busy={busy === m.id}
                      onClick={() => quickStatus(m, "Completed")}
                    >
                      ✓ Tandai Selesai
                    </Button>
                  )}
                  <Button variant="secondary" onClick={() => setEditing(m)}>
                    Edit / hasil meeting
                  </Button>
                  <Button
                    variant="ghost"
                    busy={busy === m.id}
                    disabled={!calendar.data?.connected}
                    onClick={() => sync(m)}
                  >
                    {m.calendar_state === "synced"
                      ? "Sinkronkan ulang"
                      : "Sinkronkan Calendar"}
                  </Button>
                </>
              )}
              {m.calendar_link && (
                <a
                  href={m.calendar_link}
                  target="_blank"
                  rel="noreferrer"
                  className="text-button"
                >
                  Buka Calendar ↗
                </a>
              )}
            </div>
          </article>
        ))}
      </div>
      {editing !== undefined && (
        <MeetingForm
          record={r}
          current={editing}
          defaultPurpose={initialPurpose}
          onClose={() => setEditing(undefined)}
          onDone={async () => {
            await refresh();
            toast(
              "Meeting tersimpan & otomatis tercatat pada ringkasan proyek.",
            );
            setEditing(undefined);
          }}
        />
      )}
    </section>
  );
}
function MeetingForm({
  record: r,
  current,
  defaultPurpose = "Initial Meeting",
  onClose,
  onDone,
}: {
  record: RecordItem;
  current: any;
  defaultPurpose?: string;
  onClose: () => void;
  onDone: () => void | Promise<void>;
}) {
  const zone = current?.timezone || "Asia/Makassar";
  const defaultSlot = () => {
    const now = new Date();
    const start = new Date(now.getTime() + 3600000);
    start.setMinutes(0, 0, 0);
    const end = new Date(start.getTime() + 3600000);
    return {
      starts: localTime(start.toISOString(), zone),
      ends: localTime(end.toISOString(), zone),
    };
  };
  const slot = defaultSlot();
  const [v, set] = useState({
    purpose: current?.purpose || defaultPurpose,
    title: current?.title || `${r.company} / ${defaultPurpose}`,
    clientName:
      current?.client_name ||
      String(r.data.contact || r.data.authority || r.company || ""),
    starts: current ? localTime(current.starts_at, zone) : slot.starts,
    ends: current ? localTime(current.ends_at, zone) : slot.ends,
    timezone: zone,
    location: current?.location || String(r.data.lastMeetingLocation || ""),
    notes: current?.notes || "",
    attendees:
      current?.attendees.map((a: any) => a.email).join(", ") ||
      String(r.data.email || ""),
    status: current?.status || "Scheduled",
  }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const update = (key: keyof typeof v, value: string) =>
    set((old) => {
      const next = { ...old, [key]: value };
      if (
        key === "purpose" &&
        !current &&
        old.title === `${r.company} / ${old.purpose}`
      ) {
        next.title = `${r.company} / ${value}`;
      }
      if (key === "starts" && value && (!old.ends || old.ends <= value)) {
        const d = new Date(value);
        if (Number.isFinite(d.getTime())) {
          const endD = new Date(d.getTime() + 3600000);
          const pad = (n: number) => String(n).padStart(2, "0");
          next.ends = `${endD.getFullYear()}-${pad(endD.getMonth() + 1)}-${pad(endD.getDate())}T${pad(endD.getHours())}:${pad(endD.getMinutes())}`;
        }
      }
      return next;
    });
  function applyQuickPreset(daysOffset: number, hour: number) {
    const d = new Date();
    d.setDate(d.getDate() + daysOffset);
    const pad = (n: number) => String(n).padStart(2, "0");
    const dayStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    set((old) => ({
      ...old,
      starts: `${dayStr}T${pad(hour)}:00`,
      ends: `${dayStr}T${pad(hour + 1)}:00`,
    }));
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      if (!v.starts || !v.ends) throw new Error("Isi waktu mulai dan selesai.");
      const { starts, ends, attendees, ...body } = v;
      await api(
        `/api/v1/projects/${r.id}/meetings${current ? "/" + current.id : ""}`,
        {
          method: current ? "PATCH" : "POST",
          body: JSON.stringify({
            ...body,
            startsAt: starts + ":00" + offsets[v.timezone],
            endsAt: ends + ":00" + offsets[v.timezone],
            attendees: attendees
              .split(/[,;\n]/)
              .map((s: string) => s.trim())
              .filter(Boolean)
              .map((email: string) => ({ email })),
            ...(current ? { version: current.version } : {}),
          }),
        },
      );
      await onDone();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={current ? "Edit meeting" : "Jadwalkan meeting"}
      description="Simpan jadwal di CRM, kemudian sinkronkan ke Calendar. Perubahan jadwal tidak otomatis mengubah stage."
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form noValidate className="action-form" onSubmit={save}>
        <FormError error={error} />
        <label>
          Jenis meeting
          <Select
            aria-label="Jenis meeting"
            value={v.purpose}
            onChange={(e) => update("purpose", e.target.value)}
          >
            {MEETING_TYPES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </label>
        {[
          ["title", "Judul meeting"],
          ["clientName", "Nama PIC client"],
          ["location", "Lokasi / tautan meeting"],
        ].map(([key, label]) => (
          <label key={key}>
            {label}
            <Input
              aria-label={label}
              value={(v as any)[key]}
              onChange={(e) => update(key as any, e.target.value)}
            />
          </label>
        ))}
        <label>
          Zona waktu
          <Select
            aria-label="Zona waktu meeting"
            value={v.timezone}
            onChange={(e) => update("timezone", e.target.value)}
          >
            {Object.keys(offsets).map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </label>
        <div className="quick-slot-bar">
          <small className="muted">Preset waktu cepat (otomatis 1 jam):</small>
          <div className="inline-actions">
            <button
              type="button"
              className="text-button"
              onClick={() => applyQuickPreset(0, 10)}
            >
              Hari ini 10:00
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => applyQuickPreset(0, 14)}
            >
              Hari ini 14:00
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => applyQuickPreset(1, 10)}
            >
              Besok 10:00
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => applyQuickPreset(1, 14)}
            >
              Besok 14:00
            </button>
          </div>
        </div>
        <div className="form-grid">
          <label>
            Mulai
            <Input
              aria-label="Meeting mulai"
              type="datetime-local"
              value={v.starts}
              onChange={(e) => update("starts", e.target.value)}
            />
          </label>
          <label>
            Selesai
            <Input
              aria-label="Meeting selesai"
              type="datetime-local"
              value={v.ends}
              onChange={(e) => update("ends", e.target.value)}
            />
          </label>
        </div>
        <label>
          Email peserta
          <Input
            aria-label="Email peserta meeting"
            value={v.attendees}
            onChange={(e) => update("attendees", e.target.value)}
            placeholder="Pisahkan dengan koma"
          />
        </label>
        <label>
          Status meeting
          <Select
            aria-label="Status meeting"
            value={v.status}
            onChange={(e) => update("status", e.target.value)}
          >
            {["Scheduled", "Completed", "Cancelled"].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </label>
        <label>
          Catatan / evaluasi
          <textarea
            aria-label="Catatan meeting"
            value={v.notes}
            onChange={(e) => update("notes", e.target.value)}
          />
        </label>
        <div className="dialog-footer">
          <Button
            variant="secondary"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            Batal
          </Button>
          <Button busy={busy}>Simpan meeting</Button>
        </div>
      </form>
    </Modal>
  );
}
export function ProposalPanel({
  record: r,
  items,
  writable,
}: {
  record: RecordItem;
  items: any[];
  writable: boolean;
}) {
  const [editing, setEditing] = useState<any>(undefined),
    [busy, setBusy] = useState<string | null>(null),
    [progress, setProgress] = useState(0),
    [error, setError] = useState<unknown>();
  const refresh = useRefresh(),
    toast = useToast(),
    confirm = useConfirm();
  async function command(p: any, action: string) {
    if (
      !(await confirm({
        title:
          action === "send" ? "Konfirmasi pengiriman?" : "Batalkan request?",
        message:
          action === "send"
            ? "Pastikan lampiran telah dikirim kepada client. CRM akan mencatat waktu sekarang sebagai tanggal kirim; aplikasi tidak mengirim email secara otomatis."
            : "Request tetap tersimpan dalam riwayat.",
        confirmLabel:
          action === "send"
            ? "Sudah dikirim, catat sekarang"
            : "Batalkan request",
      }))
    )
      return;
    setBusy(p.id);
    setError(undefined);
    try {
      await post(`/api/v1/projects/${r.id}/proposals/${p.id}/command`, {
        version: p.version,
        action,
      });
      toast("Status proposal tersimpan.");
      refresh();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  }
  async function attach(p: any, file: File) {
    setBusy(p.id);
    setError(undefined);
    setProgress(0);
    try {
      const f = await upload(file, r.id, setProgress);
      await post(`/api/v1/projects/${r.id}/proposals/${p.id}/command`, {
        version: p.version,
        action: "attach",
        fileId: f.id,
      });
      toast("Lampiran tersimpan di Drive dan terhubung ke request.");
      refresh();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className="workspace-section">
      <div className="section-heading">
        <div>
          <h3>Proposal & LoI</h3>
          <p className="muted small">
            1. Tanggal request client → 2. Lampiran Drive → 3. Konfirmasi
            pengiriman.
          </p>
        </div>
        {writable && (
          <Button onClick={() => setEditing(null)}>Catat request</Button>
        )}
      </div>
      <FormError error={error} />
      {!items.length && (
        <EmptyState description="Simpan tanggal permintaan client terlebih dahulu. Lampiran tersedia setelah request dibuat." />
      )}
      <div className="workspace-list">
        {items.map((p) => (
          <article className="workspace-item" key={p.id}>
            <div className="section-heading">
              <h4>{p.kind}</h4>
              <Badge
                tone={
                  p.status === "Sent"
                    ? "success"
                    : p.status === "Cancelled"
                      ? "danger"
                      : ""
                }
              >
                {p.status}
              </Badge>
            </div>
            <dl className="compact-data">
              <div>
                <dt>Client request</dt>
                <dd>
                  {date(p.requested_on)} · {isoWeek(String(p.requested_on))}
                </dd>
              </div>
              <div>
                <dt>Dikirim</dt>
                <dd>
                  {p.sent_at ? date(p.sent_at, true) : "Belum dikonfirmasi"}
                </dd>
              </div>
            </dl>
            {p.notes && <p>{p.notes}</p>}
            {p.file_id && (
              <a
                className="text-button"
                href={`/api/v1/drive/files/${p.file_id}/download`}
              >
                {p.file_name || "Unduh lampiran"}
              </a>
            )}
            {busy === p.id && (
              <p role="status">
                {progress ? `Mengunggah ${progress}%` : "Menyimpan..."}
              </p>
            )}
            {writable && p.status === "Draft" && (
              <div className="inline-actions">
                <Button
                  variant="secondary"
                  disabled={!!busy}
                  onClick={() => setEditing(p)}
                >
                  Edit request
                </Button>
                <label className="button secondary upload-control">
                  {p.file_id ? "Ganti lampiran" : "Unggah lampiran"}
                  <Input
                    aria-label={`Lampiran ${p.kind}`}
                    type="file"
                    disabled={!!busy}
                    onChange={(e) => {
                      if (e.target.files?.[0])
                        void attach(p, e.target.files[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                <Button
                  disabled={!p.file_id || !!busy}
                  onClick={() => command(p, "send")}
                >
                  Konfirmasi pengiriman
                </Button>
                <Button
                  variant="ghost"
                  disabled={!!busy}
                  onClick={() => command(p, "cancel")}
                >
                  Batalkan
                </Button>
              </div>
            )}
          </article>
        ))}
      </div>
      {editing !== undefined && (
        <ProposalForm
          record={r}
          current={editing}
          onClose={() => setEditing(undefined)}
          onDone={async () => {
            await refresh();
            toast("Data tersimpan.");
            setEditing(undefined);
          }}
        />
      )}
    </section>
  );
}
function ProposalForm({
  record: r,
  current,
  onClose,
  onDone,
}: {
  record: RecordItem;
  current: any;
  onClose: () => void;
  onDone: () => void | Promise<void>;
}) {
  const [kind, setKind] = useState(current?.kind || "Proposal"),
    [requestedOn, setDate] = useState(
      current?.requested_on?.slice(0, 10) || "",
    ),
    [notes, setNotes] = useState(current?.notes || ""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  return (
    <Modal
      title={current ? "Edit request proposal" : "Request proposal / LoI"}
      description="Tanggal request wajib sebelum mengunggah lampiran. Tanggal kirim dicatat otomatis saat pengiriman dikonfirmasi."
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        noValidate
        className="action-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(undefined);
          try {
            await api(
              `/api/v1/projects/${r.id}/proposals${current ? "/" + current.id : ""}`,
              {
                method: current ? "PATCH" : "POST",
                body: JSON.stringify({
                  kind,
                  requestedOn,
                  notes,
                  ...(current ? { version: current.version } : {}),
                }),
              },
            );
            await onDone();
          } catch (e) {
            setError(e);
          } finally {
            setBusy(false);
          }
        }}
      >
        <FormError error={error} />
        <label>
          Jenis
          <Select
            aria-label="Jenis proposal"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option>Proposal</option>
            <option>LoI</option>
          </Select>
        </label>
        <label>
          Tanggal client request
          <Input
            aria-label="Tanggal client request"
            type="date"
            value={requestedOn}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label>
          Catatan
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <div className="dialog-footer">
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={onClose}
          >
            Batal
          </Button>
          <Button busy={busy}>Simpan request</Button>
        </div>
      </form>
    </Modal>
  );
}
export function HandoverPanel({
  record: r,
  items,
  writable,
  onBusyChange,
}: {
  record: RecordItem;
  items: any[];
  writable: boolean;
  onBusyChange?: (busy: boolean) => void;
}) {
  const catalog = useCatalog(),
    refresh = useRefresh(),
    toast = useToast();
  const [status, setStatus] = useState(
    String(r.data.handoverStatus || "Belum"),
  ),
    [closer, setCloser] = useState(String(r.data.closerId || "")),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  useEffect(() => {
    onBusyChange?.(busy);
    return () => onBusyChange?.(false);
  }, [busy, onBusyChange]);
  return (
    <section className="workspace-section">
      <h3>Handover ke CL</h3>
      <p className="muted">
        Partial mencatat kolaborasi dengan CL dan mempertahankan PIC saat ini.
        Full memindahkan PIC ke CL. Waktu handover dicatat otomatis; riwayat
        tidak ditimpa.
      </p>
      <dl className="compact-data">
        <div>
          <dt>Status saat ini</dt>
          <dd>{String(r.data.handoverStatus || "Belum")}</dd>
        </div>
        <div>
          <dt>CL penerima</dt>
          <dd>{String(r.data.closerName || "Belum ditentukan")}</dd>
        </div>
        <div>
          <dt>Handover terakhir</dt>
          <dd>{date(r.handover_at, true)}</dd>
        </div>
      </dl>
      {writable && (
        <form
          noValidate
          className="action-form workspace-item"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(undefined);
            try {
              await post(`/api/v1/projects/${r.id}/handover`, {
                version: r.version,
                status,
                closerId: status === "Belum" ? null : closer || null,
                reason,
              });
              await refresh();
              toast("Handover tersimpan.");
              setReason("");
            } catch (e) {
              setError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          <FormError error={error} />
          <label>
            Status handover
            <Select
              aria-label="Status handover"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              {HANDOVER_STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </label>
          {status !== "Belum" && (
            <label>
              CL penerima
              <Select
                aria-label="CL penerima"
                value={closer}
                onChange={(e) => setCloser(e.target.value)}
              >
                <option value="">Pilih CL aktif</option>
                {(catalog.data?.users || [])
                  .filter(
                    (u: any) =>
                      u.role === "CL" && u.account_type === "permanent",
                  )
                  .map((u: any) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
              </Select>
            </label>
          )}
          <label>
            Catatan handover
            <textarea
              aria-label="Catatan handover"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <Button busy={busy}>Simpan handover</Button>
        </form>
      )}
      <div className="timeline">
        {items.map((h) => (
          <div className="timeline-item" key={h.id}>
            <div>
              <strong>
                {h.status}
                {h.closer_name ? " · " + h.closer_name : ""}
              </strong>
              <p>{h.reason}</p>
              <small>
                {date(h.occurred_at, true)} · {h.actor_name}
              </small>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
