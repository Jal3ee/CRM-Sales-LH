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
  evaluateSqlQualification,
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
  const h = r.health;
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
      {r.type === "potential" && h && (
        <span
          title={`Hari tanpa aktivitas client tercatat (ambang ${h.rotten_threshold} hari). Aktivitas terakhir: ${date(h.last_activity_at, true)}. Edit data tidak mereset hitungan.`}
        >
          Rotten Days
          <strong
            style={{
              color: h.rotten
                ? "var(--danger, #ff6b6b)"
                : h.stagnant
                  ? "var(--warning, #f0b429)"
                  : undefined,
            }}
          >
            {h.rotten ? "⚠ " : ""}
            {h.rotten_days} hari
            {h.stagnant_days > 0 ? ` (Stagnant ${h.stagnant_days} hr)` : ""}
          </strong>
        </span>
      )}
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
export function FonnteIntegration() {
  const status = useQuery({
    queryKey: ["fonnte-status"],
    queryFn: () => api("/api/v1/fonnte/status"),
  }),
    preview = useQuery({
      queryKey: ["fonnte-preview"],
      queryFn: () => api("/api/v1/fonnte/preview"),
    }),
    toast = useToast(),
    { user } = useAuth();
  const [token, setToken] = useState(""),
    [target, setTarget] = useState(""),
    [digestHour, setDigestHour] = useState("8"),
    [enabled, setEnabled] = useState(false),
    [syncedInit, setSyncedInit] = useState(false),
    [busy, setBusy] = useState(false),
    [testBusy, setTestBusy] = useState(false);

  useEffect(() => {
    if (status.data && !syncedInit) {
      setTarget(status.data.target || "");
      setDigestHour(String(status.data.digestHour ?? 8));
      setEnabled(Boolean(status.data.enabled));
      setSyncedInit(true);
    }
  }, [status.data, syncedInit]);

  async function saveConfig(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await post("/api/v1/fonnte/config", {
        ...(token.trim() ? { token: token.trim() } : {}),
        target: target.trim(),
        enabled,
        digestHour: Math.max(0, Math.min(23, Number(digestHour) || 8)),
      });
      setToken("");
      await status.refetch();
      toast("Konfigurasi WhatsApp Fonnte Daily Digest tersimpan.");
    } catch (err) {
      toast((err as Error).message, true);
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    setTestBusy(true);
    try {
      await post("/api/v1/fonnte/test-digest", {});
      await status.refetch();
      toast("Daily Digest WhatsApp berhasil dikirim lewat Fonnte!");
    } catch (err) {
      toast((err as Error).message, true);
    } finally {
      setTestBusy(false);
    }
  }

  return (
    <section className="panel calendar-integration" style={{ marginTop: 14 }}>
      <div className="section-heading">
        <div>
          <h3>WhatsApp Daily Digest (Fonnte)</h3>
          <p className="muted small">
            Pengingat proaktif harian otomatis (Potential jatuh tempo, Stagnant/Rotten, SLA, dan ringkasan Deal minggu ini). Data <code>Legacy Review</code> otomatis dilewati.
          </p>
        </div>
        <Badge tone={status.data?.configured && status.data?.enabled ? "success" : "warning"}>
          {status.data?.configured
            ? status.data?.enabled
              ? "Aktif Harian"
              : "Token Tersimpan (Nonaktif)"
            : "Token Belum Diisi"}
        </Badge>
      </div>
      {status.error && <FormError error={status.error} />}
      {user && canAdmin(user.role) && (
        <form onSubmit={saveConfig} className="action-form" style={{ marginTop: 10 }}>
          <div className="form-grid">
            <label>
              API Token Fonnte {status.data?.configured ? "(Sudah terisi · isi hanya jika ganti)" : ""}
              <Input
                type="password"
                aria-label="API Token Fonnte"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder={status.data?.configured ? "••••••••••••" : "Masukkan Token Fonnte"}
              />
            </label>
            <label>
              Nomor WA / Group ID Target
              <Input
                aria-label="Nomor atau Group ID Target Fonnte"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="6281234567890 atau 120363...@g.us"
              />
            </label>
            <label>
              Jam Kirim Harian (WITA 0–23)
              <Input
                type="number"
                min={0}
                max={23}
                aria-label="Jam kirim Daily Digest"
                value={digestHour}
                onChange={(e) => setDigestHour(e.target.value)}
              />
            </label>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 13 }}>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            <span>Aktifkan pengiriman otomatis Daily Digest setiap hari</span>
          </label>
          <div className="inline-actions" style={{ flexWrap: "wrap", gap: 8 }}>
            <Button busy={busy}>Simpan Konfigurasi Fonnte</Button>
            <Button
              type="button"
              variant="secondary"
              busy={testBusy}
              disabled={!status.data?.configured || !target.trim()}
              onClick={sendTest}
            >
              Kirim Test Digest Sekarang
            </Button>
            {status.data?.lastDigestDay && (
              <small className="muted">
                Terkirim terakhir: <strong>{status.data.lastDigestDay}</strong>
              </small>
            )}
          </div>
        </form>
      )}
      {preview.data?.message && (
        <details style={{ marginTop: 12 }}>
          <summary className="text-button" style={{ cursor: "pointer" }}>
            Lihat Preview Pesan Daily Digest Hari Ini
          </summary>
          <pre
            style={{
              marginTop: 8,
              padding: 12,
              borderRadius: 8,
              background: "var(--inset)",
              fontSize: 12,
              whiteSpace: "pre-wrap",
              fontFamily: "inherit",
            }}
          >
            {preview.data.message}
          </pre>
        </details>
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
                  <dt>Lokasi / Google Meet</dt>
                  <dd>
                    {m.location.includes("https://") ? (
                      <a
                        href={
                          m.location.match(/https:\/\/[^\s]+/)?.[0] ||
                          m.location
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="text-button"
                      >
                        {m.location.includes("meet.google.com")
                          ? "🎥 Gabung Google Meet ↗"
                          : m.location}
                      </a>
                    ) : (
                      m.location
                    )}
                  </dd>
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
              <div className="meeting-attendees-row">
                <small className="muted">Undangan Terintegrasi:</small>
                <div className="inline-actions" style={{ flexWrap: "wrap", gap: 6, marginTop: 4 }}>
                  {m.attendees.map((a: any) => (
                    <Badge
                      key={a.email}
                      tone={
                        a.email === "sales@lindungihutan.com"
                          ? "success"
                          : a.email.endsWith("@lindungihutan.com")
                            ? "warning"
                            : ""
                      }
                    >
                      {a.displayName
                        ? `${a.displayName} (${a.email})`
                        : a.email}
                    </Badge>
                  ))}
                </div>
              </div>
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
                      ? "Sinkronkan ulang GMeet"
                      : "Buat GMeet & Sinkronkan"}
                  </Button>
                </>
              )}
              {m.location?.includes("meet.google.com") && (
                <a
                  href={
                    m.location.match(/https:\/\/meet\.google\.com\/[^\s]+/)?.[0] ||
                    m.location
                  }
                  target="_blank"
                  rel="noreferrer"
                  className="text-button"
                >
                  🎥 Buka Google Meet ↗
                </a>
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
              <a
                href={buildGoogleCalendarTemplateUrl(m, r)}
                target="_blank"
                rel="noreferrer"
                className="text-button"
              >
                📅 Quick GCal & GMeet ↗
              </a>
            </div>
          </article>
        ))}
      </div>
      {editing !== undefined && (
        <MeetingForm
          record={r}
          current={editing}
          defaultPurpose={initialPurpose}
          calendarConnected={!!calendar.data?.connected}
          onClose={() => setEditing(undefined)}
          onDone={async (synced?: boolean) => {
            await refresh();
            toast(
              synced
                ? "Jadwal tersimpan, Google Meet dibuat & undangan terkirim!"
                : "Meeting tersimpan & otomatis tercatat pada ringkasan proyek.",
            );
            setEditing(undefined);
          }}
        />
      )}
    </section>
  );
}
const ALWAYS_SALES_EMAIL = "sales@lindungihutan.com";
function buildGoogleCalendarTemplateUrl(m: any, r: RecordItem) {
  const fmt = (iso: string) =>
    new Date(iso)
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}Z$/, "Z");
  const guestEmails = Array.from(
    new Set([
      ALWAYS_SALES_EMAIL,
      ...(m.attendees || []).map((a: any) => String(a.email || "").trim()).filter(Boolean),
    ]),
  );
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: m.title || `${r.company} / ${m.purpose}`,
    dates: `${fmt(m.starts_at)}/${fmt(m.ends_at)}`,
    details: `CRM Project: ${r.code} (${r.company})\nPIC Client: ${m.client_name}\n${m.notes || ""}`.trim(),
    location: m.location || "Google Meet",
    add: guestEmails.join(","),
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
function MeetingForm({
  record: r,
  current,
  defaultPurpose = "Initial Meeting",
  calendarConnected = false,
  onClose,
  onDone,
}: {
  record: RecordItem;
  current: any;
  defaultPurpose?: string;
  calendarConnected?: boolean;
  onClose: () => void;
  onDone: (synced?: boolean) => void | Promise<void>;
}) {
  const catalog = useCatalog();
  const { user: currentUser } = useAuth();
  const teamUsers: Array<{
    id: string;
    name: string;
    email?: string | null;
    role: string;
  }> = catalog.data?.users || [];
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
  const existingAttendeeEmails: string[] = (current?.attendees || [])
    .map((a: any) => String(a.email || "").trim().toLowerCase())
    .filter((e: string) => e && e !== ALWAYS_SALES_EMAIL && e !== "sales@lindungihuta.com");
  const teamEmailSet = new Set(
    teamUsers
      .map((u) => (u.email || "").trim().toLowerCase())
      .filter(Boolean),
  );
  const initialClientEmails = current
    ? existingAttendeeEmails.filter((e) => !teamEmailSet.has(e)).join(", ")
    : String(r.data.email || "");
  const initialTeammateEmails = current
    ? existingAttendeeEmails.filter((e) => teamEmailSet.has(e))
    : currentUser?.email
      ? [currentUser.email.toLowerCase()]
      : [];

  const [v, set] = useState({
    purpose: current?.purpose || defaultPurpose,
    title: current?.title || `${r.company} / ${defaultPurpose}`,
    clientName:
      current?.client_name ||
      String(r.data.contact || r.data.authority || r.company || ""),
    clientEmail: initialClientEmails,
    starts: current ? localTime(current.starts_at, zone) : slot.starts,
    ends: current ? localTime(current.ends_at, zone) : slot.ends,
    timezone: zone,
    location:
      current?.location ||
      String(r.data.lastMeetingLocation || "Google Meet (Auto-Create)"),
    notes: current?.notes || "",
    status: current?.status || "Scheduled",
  }),
    [selectedTeammates, setSelectedTeammates] = useState<string[]>(
      initialTeammateEmails,
    ),
    [customTeammateEmail, setCustomTeammateEmail] = useState(""),
    [autoGmeet, setAutoGmeet] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();

  useEffect(() => {
    if (current && teamUsers.length > 0) {
      const tSet = new Set(
        teamUsers
          .map((u) => (u.email || "").trim().toLowerCase())
          .filter(Boolean),
      );
      const tEmails = existingAttendeeEmails.filter((e) => tSet.has(e));
      const cEmails = existingAttendeeEmails.filter((e) => !tSet.has(e));
      if (tEmails.length > 0) {
        setSelectedTeammates((prev) =>
          Array.from(new Set([...prev, ...tEmails])),
        );
        set((old) => ({ ...old, clientEmail: cEmails.join(", ") }));
      }
    }
  }, [teamUsers.length]);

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

  function toggleTeammateEmail(email: string) {
    const clean = email.trim().toLowerCase();
    if (!clean) return;
    setSelectedTeammates((prev) =>
      prev.includes(clean) ? prev.filter((e) => e !== clean) : [...prev, clean],
    );
  }

  function addCustomTeammate() {
    const clean = customTeammateEmail.trim().toLowerCase();
    if (!clean) return;
    if (!selectedTeammates.includes(clean)) {
      setSelectedTeammates((prev) => [...prev, clean]);
    }
    setCustomTeammateEmail("");
  }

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

  const startParts = (v.starts || "").split("T");
  const startDate = startParts[0] || "";
  const startTime = startParts[1] || "10:00";
  const endParts = (v.ends || "").split("T");
  const endTime = endParts[1] || "11:00";

  function setDateAndTimes(newDate: string, newStartTime: string, newEndTime?: string) {
    if (!newDate) return;
    const st = newStartTime || "10:00";
    let et = newEndTime || endTime || "11:00";
    if (et <= st) {
      const [h, m] = st.split(":").map(Number);
      const nextH = Math.min(23, (Number.isFinite(h) ? h : 10) + 1);
      et = `${String(nextH).padStart(2, "0")}:${String(Number.isFinite(m) ? m : 0).padStart(2, "0")}`;
    }
    set((old) => ({
      ...old,
      starts: `${newDate}T${st}`,
      ends: `${newDate}T${et}`,
    }));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      if (!v.starts || !v.ends) throw new Error("Isi tanggal dan jam meeting.");
      const { starts, ends, clientEmail, ...body } = v;
      const clientList = clientEmail
        .split(/[,;\n]/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
        .map((email) => ({
          email,
          ...(v.clientName ? { displayName: v.clientName } : {}),
        }));
      const teammateList = selectedTeammates.map((email) => {
        const found = teamUsers.find(
          (u) => (u.email || "").trim().toLowerCase() === email,
        );
        return {
          email,
          ...(found?.name ? { displayName: found.name } : {}),
        };
      });
      const combinedMap = new Map<
        string,
        { email: string; displayName?: string }
      >();
      for (const item of [
        ...clientList,
        ...teammateList,
        { email: ALWAYS_SALES_EMAIL, displayName: "Sales LindungiHutan" },
      ]) {
        if (!combinedMap.has(item.email)) {
          combinedMap.set(item.email, item);
        }
      }
      const saved = await api(
        `/api/v1/projects/${r.id}/meetings${current ? "/" + current.id : ""}`,
        {
          method: current ? "PATCH" : "POST",
          body: JSON.stringify({
            ...body,
            startsAt: starts + ":00" + offsets[v.timezone],
            endsAt: ends + ":00" + offsets[v.timezone],
            attendees: Array.from(combinedMap.values()),
            autoSync: autoGmeet,
            sendInvites: autoGmeet,
            createMeet: autoGmeet,
            ...(current ? { version: current.version } : {}),
          }),
        },
      );
      await onDone(saved?.calendar_state === "synced");
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      wide
      title={current ? "Edit Meeting & Google Meet" : "Set Up Google Meet & Jadwal"}
      description="Tinggal ketik email PIC Client, pilih tanggal & jam, serta pilih rekan tim. Otomatis tag sales@lindungihutan.com dan membuat room Google Meet."
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        noValidate
        className="action-form"
        style={{ display: "flex", flexDirection: "column", gap: 18 }}
        onSubmit={save}
      >
        <FormError error={error} />
        <div className="form-grid" style={{ alignItems: "start" }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, margin: 0 }}>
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
          <label style={{ display: "flex", flexDirection: "column", gap: 6, margin: 0 }}>
            Judul meeting
            <Input
              aria-label="Judul meeting"
              value={v.title}
              onChange={(e) => update("title", e.target.value)}
            />
          </label>
        </div>

        <div className="form-grid" style={{ alignItems: "start" }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, margin: 0 }}>
            Nama PIC Client
            <Input
              aria-label="Nama PIC client"
              value={v.clientName}
              onChange={(e) => update("clientName", e.target.value)}
              placeholder="Contoh: Budi Santoso"
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, margin: 0 }}>
            Email PIC Client (Auto-Invite)
            <Input
              aria-label="Email peserta meeting"
              type="email"
              value={v.clientEmail}
              onChange={(e) => update("clientEmail", e.target.value)}
              placeholder="pic@perusahaanklien.com (pisahkan koma jika >1)"
            />
          </label>
        </div>

        <div
          style={{
            background: "var(--inset)",
            border: "1px solid var(--line)",
            borderRadius: 10,
            padding: "14px 16px",
            display: "flex",
            flexDirection: "column",
            gap: 12,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <small className="muted">
              <strong>Tanggal & Jam Meeting</strong> (Zona: {v.timezone})
            </small>
            <div className="inline-actions" style={{ gap: 6, flexWrap: "wrap" }}>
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
          <div
            className="form-grid"
            style={{
              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
              gap: 12,
              alignItems: "start",
            }}
          >
            <label style={{ display: "flex", flexDirection: "column", gap: 6, margin: 0 }}>
              Tanggal
              <Input
                aria-label="Tanggal meeting"
                type="date"
                value={startDate}
                onChange={(e) =>
                  setDateAndTimes(e.target.value, startTime, endTime)
                }
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 6, margin: 0 }}>
              Jam Mulai
              <Input
                aria-label="Jam mulai meeting"
                type="time"
                value={startTime}
                onChange={(e) =>
                  setDateAndTimes(startDate, e.target.value, undefined)
                }
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 6, margin: 0 }}>
              Jam Selesai
              <Input
                aria-label="Jam selesai meeting"
                type="time"
                value={endTime}
                onChange={(e) =>
                  setDateAndTimes(startDate, startTime, e.target.value)
                }
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 6, margin: 0 }}>
              Zona Waktu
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
          </div>
        </div>

        <div
          style={{
            background: "var(--inset)",
            border: "1px solid var(--line)",
            borderRadius: 10,
            padding: "14px 16px",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
            }}
          >
            <small className="muted">
              <strong>Tag Otomatis & Pilih Rekan Tim (Auto-Invite Email)</strong>
            </small>
            <Badge tone="success">✓ Auto-tag: {ALWAYS_SALES_EMAIL}</Badge>
          </div>
          <div
            className="inline-actions"
            style={{ flexWrap: "wrap", gap: 6 }}
          >
            {teamUsers.map((u) => {
              const uEmail = (u.email || "").trim().toLowerCase();
              const active = uEmail && selectedTeammates.includes(uEmail);
              return (
                <button
                  key={u.id}
                  type="button"
                  className={active ? "button primary small" : "button secondary small"}
                  style={{ padding: "5px 10px", fontSize: 12 }}
                  onClick={() => {
                    if (uEmail) {
                      toggleTeammateEmail(uEmail);
                    } else {
                      const fallback = `${u.name.toLowerCase().replace(/[^a-z0-9]/g, "")}@lindungihutan.com`;
                      toggleTeammateEmail(fallback);
                    }
                  }}
                >
                  {active ? "✓ " : "+ "}
                  {u.name} ({u.role})
                  {u.email ? ` · ${u.email}` : ""}
                </button>
              );
            })}
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "stretch",
              gap: 8,
              width: "100%",
            }}
          >
            <Input
              aria-label="Tambah email rekan tim"
              type="email"
              style={{ flex: 1 }}
              value={customTeammateEmail}
              onChange={(e) => setCustomTeammateEmail(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addCustomTeammate();
                }
              }}
              placeholder="Ketik email rekan tambahan (mis. rekan@lindungihutan.com)"
            />
            <Button
              type="button"
              variant="secondary"
              style={{ flexShrink: 0 }}
              onClick={addCustomTeammate}
            >
              + Tambah Rekan
            </Button>
          </div>
          {selectedTeammates.length > 0 && (
            <div
              className="inline-actions"
              style={{ flexWrap: "wrap", gap: 6 }}
            >
              {selectedTeammates.map((email) => (
                <Badge key={email} tone="warning">
                  {email}{" "}
                  <button
                    type="button"
                    onClick={() => toggleTeammateEmail(email)}
                    style={{
                      background: "none",
                      border: "none",
                      color: "inherit",
                      cursor: "pointer",
                      marginLeft: 4,
                      fontWeight: 700,
                    }}
                  >
                    ×
                  </button>
                </Badge>
              ))}
            </div>
          )}
        </div>

        <div className="form-grid" style={{ alignItems: "start" }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, margin: 0 }}>
            Lokasi / Tautan Google Meet
            <Input
              aria-label="Lokasi / tautan meeting"
              value={v.location}
              onChange={(e) => update("location", e.target.value)}
              placeholder="Otomatis terisi link Google Meet saat tersinkron"
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, margin: 0 }}>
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
        </div>

        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            cursor: "pointer",
            fontSize: 13,
          }}
        >
          <input
            type="checkbox"
            checked={autoGmeet}
            onChange={(e) => setAutoGmeet(e.target.checked)}
          />
          <span>
            <strong>Auto-Create Google Meet & Kirim Undangan Email</strong> ke{" "}
            <code>{ALWAYS_SALES_EMAIL}</code>, rekan terpilih, dan PIC Client
            {!calendarConnected &&
              " (akan langsung aktif begitu Google Calendar dihubungkan di Integrasi)"}
          </span>
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: 6, margin: 0 }}>
          Agenda / Catatan & Evaluasi Meeting
          <textarea
            aria-label="Catatan meeting"
            rows={3}
            value={v.notes}
            onChange={(e) => update("notes", e.target.value)}
            placeholder="Agenda pembahasan atau hasil evaluasi meeting..."
          />
        </label>
        <div className="dialog-footer" style={{ marginTop: 4 }}>
          <Button
            variant="secondary"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            Batal
          </Button>
          <Button busy={busy}>
            {autoGmeet && calendarConnected
              ? "Simpan & Buat Google Meet"
              : "Simpan & Jadwalkan Meeting"}
          </Button>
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
    toast = useToast(),
    { user } = useAuth();
  const [status, setStatus] = useState(
    String(r.data.handoverStatus || "Belum"),
  ),
    [closer, setCloser] = useState(String(r.data.closerId || "")),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [confirmBusy, setConfirmBusy] = useState<string | null>(null),
    [error, setError] = useState<unknown>();
  const sqlEval = evaluateSqlQualification(r as any);
  useEffect(() => {
    onBusyChange?.(busy);
    return () => onBusyChange?.(false);
  }, [busy, onBusyChange]);
  async function confirmSql(kind: "manager" | "lead") {
    setConfirmBusy(kind);
    setError(undefined);
    try {
      await post(`/api/v1/projects/${r.id}/sql-confirm`, {
        version: r.version,
        kind,
        note: "",
      });
      await refresh();
      toast(
        kind === "manager"
          ? "Konfirmasi Manager (Forecast SQL) tercatat."
          : "Konfirmasi Lead (Cycle Time & Next Action SQL) tercatat.",
      );
    } catch (e) {
      setError(e);
    } finally {
      setConfirmBusy(null);
    }
  }
  return (
    <section className="workspace-section">
      <div className="workspace-item" style={{ marginBottom: 16 }}>
        <div className="section-heading">
          <div>
            <h4>Status Kualifikasi SQL (Konversi Otomatis CRM)</h4>
            <p className="muted small">
              Mengukur kelayakan SQL Submitted, SQL Accepted, Punishment Tracker,
              serta konfirmasi Manager & Lead.
            </p>
          </div>
          <div className="inline-actions">
            <Badge
              tone={
                sqlEval.category === "SQL Accepted"
                  ? "success"
                  : sqlEval.category === "SQL Submitted"
                    ? "warning"
                    : "danger"
              }
            >
              {sqlEval.category}
            </Badge>
            {sqlEval.submitted && (
              <Badge tone={sqlEval.punishmentTracker ? "danger" : "success"}>
                {sqlEval.punishmentTracker
                  ? "⚠ Punishment Tracker Aktif (Non-Ideal)"
                  : "✓ Kondisi Ideal (0 Rotten)"}
              </Badge>
            )}
          </div>
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: 8,
            margin: "10px 0",
            fontSize: 13,
          }}
        >
          <div>
            {sqlEval.checks.funnelDecision ? "✓" : "✗"} Funnel:{" "}
            <strong>{String(r.data.funnel || "Prospect")}</strong> (Wajib{" "}
            <code>Decision</code>)
          </div>
          <div>
            {sqlEval.checks.stageMinimumProposalSent ? "✓" : "✗"} Stage:{" "}
            <strong>{r.status}</strong> (Min. <code>Proposal Sent</code>)
          </div>
          <div>
            {sqlEval.checks.assignedSalesperson ? "✓" : "✗"} Assigned to:{" "}
            <strong>{r.owner_name}</strong>
          </div>
          <div>
            {sqlEval.checks.handoverAccepted ? "✓" : "✗"} Handover BD/CL:{" "}
            <strong>{String(r.data.handoverStatus || "Belum")}</strong> (Min.{" "}
            <code>Partial</code> u/ Accepted)
          </div>
          <div>
            {sqlEval.checks.fieldsComplete ? "✓" : "✗"} Kelengkapan A–N, V, Z:{" "}
            <strong>
              {sqlEval.checks.fieldsComplete
                ? "Lengkap"
                : `Kurang ${sqlEval.missingFields.join(", ")}`}
            </strong>
          </div>
          <div>
            {sqlEval.checks.idealHealthAndSla ? "✓" : "✗"} Cycle Time & Rotten:{" "}
            <strong>
              {r.health?.rotten
                ? `Rotten (${r.health.rotten_days} hr)`
                : "Ideal (Tanpa Rotten)"}
            </strong>
          </div>
        </div>
        <div
          className="inline-actions"
          style={{
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
            paddingTop: 8,
            borderTop: "1px solid var(--border)",
          }}
        >
          <div style={{ fontSize: 12 }}>
            <span style={{ marginRight: 12 }}>
              Forecast Manager:{" "}
              <strong>
                {r.data.sqlManagerConfirmedAt
                  ? `✓ ${r.data.sqlManagerConfirmedBy || "Manager"} (${date(String(r.data.sqlManagerConfirmedAt), true)})`
                  : "Belum dikonfirmasi"}
              </strong>
            </span>
            <span>
              Next Action & Cycle Time Lead:{" "}
              <strong>
                {r.data.sqlLeadConfirmedAt
                  ? `✓ ${r.data.sqlLeadConfirmedBy || "Lead"} (${date(String(r.data.sqlLeadConfirmedAt), true)})`
                  : "Belum dikonfirmasi"}
              </strong>
            </span>
          </div>
          <div className="inline-actions">
            {user?.role === "Manager" && (
              <Button
                variant="secondary"
                busy={confirmBusy === "manager"}
                onClick={() => confirmSql("manager")}
              >
                {r.data.sqlManagerConfirmedAt
                  ? "✓ Perbarui Konfirmasi Forecast (Mgr)"
                  : "Konfirmasi Forecast (Manager)"}
              </Button>
            )}
            {user && ["Lead", "Manager"].includes(user.role) && (
              <Button
                variant="secondary"
                busy={confirmBusy === "lead"}
                onClick={() => confirmSql("lead")}
              >
                {r.data.sqlLeadConfirmedAt
                  ? "✓ Perbarui Cek Next Action (Lead)"
                  : "Konfirmasi Next Action (Lead)"}
              </Button>
            )}
          </div>
        </div>
      </div>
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
