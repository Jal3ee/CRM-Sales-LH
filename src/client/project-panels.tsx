import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, post, upload, date, today } from "./api";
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
          ? "Project ID"
          : r.type === "leads"
            ? "Company ID"
            : "ID"}
        <strong>{r.code}</strong>
      </span>
      <span>
        Created<strong>{date(r.entered_at, true)}</strong>
      </span>
      <span>
        Week
        <strong>
          {r.entered_week ? `${r.entered_week_year}-${r.entered_week}` : "\u2014"}
        </strong>
      </span>
      {r.type === "potential" && h && (
        <span
          data-tooltip={`Days without client activity (threshold: ${h.rotten_threshold}d). Last activity: ${date(h.last_activity_at, true)}.`}
          data-tooltip-wrap="true"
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
            {h.rotten_days}d
            {h.stagnant_days > 0 ? ` (Stagnant ${h.stagnant_days}d)` : ""}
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
          {status.data?.connected ? "Connected" : "Disconnected"}
        </Badge>
      </div>
      {status.error && <FormError error={status.error} />}
      <small className="muted">OAuth Redirect URI</small>
      <code className="integration-uri">
        {status.data?.redirectUri || "Loading..."}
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
            ? "Reconnect Calendar"
            : "Connect Google Calendar"}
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
      toast("WhatsApp digest settings saved.");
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
      toast("Test digest sent.");
    } catch (err) {
      toast((err as Error).message, true);
    } finally {
      setTestBusy(false);
    }
  }

  return (
    <section className="panel calendar-integration" style={{ marginTop: 14 }}>
      <div className="section-heading">
        <h3>WhatsApp Daily Digest (Fonnte)</h3>
        <Badge
          tone={
            status.data?.configured && status.data?.enabled
              ? "success"
              : "warning"
          }
        >
          {status.data?.configured
            ? status.data?.enabled
              ? "Active"
              : "Paused"
            : "Not Configured"}
        </Badge>
      </div>
      {status.error && <FormError error={status.error} />}
      {user && canAdmin(user.role) && (
        <form
          onSubmit={saveConfig}
          className="action-form"
          style={{ marginTop: 10 }}
        >
          <div className="form-grid">
            <label>
              Fonnte API Token{" "}
              {status.data?.configured ? "(leave blank to keep)" : ""}
              <Input
                type="password"
                aria-label="Fonnte API Token"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder={
                  status.data?.configured
                    ? "••••••••••••"
                    : "Enter Fonnte token"
                }
              />
            </label>
            <label>
              Target Phone / Group ID
              <Input
                aria-label="Target Phone or Group ID"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="6281234567890 or 120363...@g.us"
              />
            </label>
            <label>
              Send Hour (WITA 0–23)
              <Input
                type="number"
                min={0}
                max={23}
                aria-label="Daily digest hour"
                value={digestHour}
                onChange={(e) => setDigestHour(e.target.value)}
              />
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
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            <span>Enable daily automatic digest</span>
          </label>
          <div className="inline-actions" style={{ flexWrap: "wrap", gap: 8 }}>
            <Button busy={busy}>Save Settings</Button>
            <Button
              type="button"
              variant="secondary"
              busy={testBusy}
              disabled={!status.data?.configured || !target.trim()}
              onClick={sendTest}
            >
              Send Test Digest
            </Button>
            {status.data?.lastDigestDay && (
              <small className="muted">
                Last sent: <strong>{status.data.lastDigestDay}</strong>
              </small>
            )}
          </div>
        </form>
      )}
      {preview.data?.message && (
        <details style={{ marginTop: 12 }}>
          <summary className="text-button" style={{ cursor: "pointer" }}>
            Preview Today's Digest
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
        title: "Send meeting invites?",
        message: `Sync "${m.title}" and send Google Calendar invites to ${m.attendees.length} attendee(s)?`,
        confirmLabel: "Sync & Invite",
      }));
    if (m.attendees.length && !invites) return;
    setBusy(m.id);
    setError(undefined);
    try {
      await post(`/api/v1/projects/${r.id}/meetings/${m.id}/sync`, {
        version: m.version,
        sendInvites: !!invites,
      });
      toast("Meeting synced to Google Calendar.");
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
          ? "Meeting marked completed."
          : "Meeting cancelled.",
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
        <h3>Client Meetings</h3>
        {writable && (
          <div className="inline-actions">
            <Button
              variant="secondary"
              onClick={() => {
                setInitialPurpose("Initial Meeting");
                setEditing(null);
              }}
            >
              + Initial Meet
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setInitialPurpose("Negotiation Meeting");
                setEditing(null);
              }}
            >
              + Nego Meet
            </Button>
            <Button
              onClick={() => {
                setInitialPurpose("Follow-up");
                setEditing(null);
              }}
            >
              Add Meeting
            </Button>
          </div>
        )}
      </div>
      <FormError error={error} />
      {!items.length && <EmptyState description="No meetings scheduled." />}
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
                <p>Client PIC: {m.client_name}</p>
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
                <dt>Start</dt>
                <dd>
                  {date(m.starts_at, true)} · {m.timezone}
                </dd>
              </div>
              <div>
                <dt>End</dt>
                <dd>{date(m.ends_at, true)}</dd>
              </div>
              <div>
                <dt>Calendar</dt>
                <dd>
                  {m.calendar_state === "synced"
                    ? "Synced"
                    : m.calendar_state === "error"
                      ? "Sync failed"
                      : "Saved in CRM"}
                </dd>
              </div>
              {m.location && (
                <div>
                  <dt>Location</dt>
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
                          ? "Join Google Meet ↗"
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
                  <dt>Completed</dt>
                  <dd>{date(m.completed_at, true)}</dd>
                </div>
              )}
            </dl>
            {m.notes && (
              <div className="meeting-notes-box">
                <small className="muted">Notes:</small>
                <p className="preserve-lines">{m.notes}</p>
              </div>
            )}
            {m.attendees?.length > 0 && (
              <div className="meeting-attendees-row">
                <small className="muted">Attendees:</small>
                <div
                  className="inline-actions"
                  style={{ flexWrap: "wrap", gap: 6, marginTop: 4 }}
                >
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
                      ✓ Mark Completed
                    </Button>
                  )}
                  <Button variant="secondary" onClick={() => setEditing(m)}>
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    busy={busy === m.id}
                    disabled={!calendar.data?.connected}
                    onClick={() => sync(m)}
                  >
                    {m.calendar_state === "synced"
                      ? "Resync Meet"
                      : "Create Meet & Sync"}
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
                  Open Meet ↗
                </a>
              )}
              {m.calendar_link && (
                <a
                  href={m.calendar_link}
                  target="_blank"
                  rel="noreferrer"
                  className="text-button"
                >
                  Open Calendar ↗
                </a>
              )}
              <a
                href={buildGoogleCalendarTemplateUrl(m, r)}
                target="_blank"
                rel="noreferrer"
                className="text-button"
              >
                Quick GCal ↗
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
                ? "Meeting scheduled and synced to Google Meet."
                : "Meeting saved.",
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
      ...(m.attendees || [])
        .map((a: any) => String(a.email || "").trim())
        .filter(Boolean),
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
    .filter(
      (e: string) =>
        e && e !== ALWAYS_SALES_EMAIL && e !== "sales@lindungihuta.com",
    );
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

  function setDateAndTimes(
    newDate: string,
    newStartTime: string,
    newEndTime?: string,
  ) {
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
      if (!v.starts || !v.ends)
        throw new Error("Date and time are required.");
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
      title={current ? "Edit Meeting" : "Schedule Meeting"}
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
          <label
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 6,
              margin: 0,
            }}
          >
            Meeting Type
            <Select
              aria-label="Meeting type"
              value={v.purpose}
              onChange={(e) => update("purpose", e.target.value)}
            >
              {MEETING_TYPES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </label>
          <label
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 6,
              margin: 0,
            }}
          >
            Title
            <Input
              aria-label="Meeting title"
              value={v.title}
              onChange={(e) => update("title", e.target.value)}
            />
          </label>
        </div>

        <div className="form-grid" style={{ alignItems: "start" }}>
          <label
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 6,
              margin: 0,
            }}
          >
            Client PIC
            <Input
              aria-label="Client PIC"
              value={v.clientName}
              onChange={(e) => update("clientName", e.target.value)}
              placeholder="Full name"
            />
          </label>
          <label
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 6,
              margin: 0,
            }}
          >
            Client Email
            <Input
              aria-label="Client email"
              type="email"
              value={v.clientEmail}
              onChange={(e) => update("clientEmail", e.target.value)}
              placeholder="name@company.com (comma-separated)"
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
              <strong>Date & Time</strong> ({v.timezone})
            </small>
            <div className="inline-actions" style={{ gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className="text-button"
                onClick={() => applyQuickPreset(0, 10)}
              >
                Today 10:00
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => applyQuickPreset(0, 14)}
              >
                Today 14:00
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => applyQuickPreset(1, 10)}
              >
                Tomorrow 10:00
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => applyQuickPreset(1, 14)}
              >
                Tomorrow 14:00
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
            <label
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 6,
                margin: 0,
              }}
            >
              Date
              <Input
                aria-label="Meeting date"
                type="date"
                value={startDate}
                onChange={(e) =>
                  setDateAndTimes(e.target.value, startTime, endTime)
                }
              />
            </label>
            <label
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 6,
                margin: 0,
              }}
            >
              Start Time
              <Input
                aria-label="Start time"
                type="time"
                value={startTime}
                onChange={(e) =>
                  setDateAndTimes(startDate, e.target.value, undefined)
                }
              />
            </label>
            <label
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 6,
                margin: 0,
              }}
            >
              End Time
              <Input
                aria-label="End time"
                type="time"
                value={endTime}
                onChange={(e) =>
                  setDateAndTimes(startDate, startTime, e.target.value)
                }
              />
            </label>
            <label
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 6,
                margin: 0,
              }}
            >
              Timezone
              <Select
                aria-label="Timezone"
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
              <strong>Team Attendees</strong>
            </small>
            <Badge tone="success">✓ {ALWAYS_SALES_EMAIL}</Badge>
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
                  className={
                    active ? "button primary small" : "button secondary small"
                  }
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
              aria-label="Add teammate email"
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
              placeholder="teammate@lindungihutan.com"
            />
            <Button
              type="button"
              variant="secondary"
              style={{ flexShrink: 0 }}
              onClick={addCustomTeammate}
            >
              + Add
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
          <label
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 6,
              margin: 0,
            }}
          >
            Location / Meet Link
            <Input
              aria-label="Location or Meet link"
              value={v.location}
              onChange={(e) => update("location", e.target.value)}
              placeholder="Google Meet link or address"
            />
          </label>
          <label
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 6,
              margin: 0,
            }}
          >
            Status
            <Select
              aria-label="Meeting status"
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
            Auto-create Google Meet & send email invites
            {!calendarConnected && " (requires Calendar connection)"}
          </span>
        </label>

        <label
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 6,
            margin: 0,
          }}
        >
          Agenda / Notes
          <textarea
            aria-label="Meeting notes"
            rows={3}
            value={v.notes}
            onChange={(e) => update("notes", e.target.value)}
            placeholder="Agenda or meeting outcome..."
          />
        </label>
        <div className="dialog-footer" style={{ marginTop: 4 }}>
          <Button
            variant="secondary"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button busy={busy}>
            {autoGmeet && calendarConnected
              ? "Save & Create Meet"
              : "Save Meeting"}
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
        title: action === "send" ? "Confirm delivery?" : "Cancel request?",
        message:
          action === "send"
            ? "Record current time as the sent timestamp?"
            : "Cancel this proposal request?",
        confirmLabel: action === "send" ? "Confirm Sent" : "Cancel Request",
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
      toast("Proposal status updated.");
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
      toast("Attachment uploaded.");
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
        <h3>Proposals & LoI</h3>
        {writable && (
          <Button onClick={() => setEditing(null)}>New Request</Button>
        )}
      </div>
      <FormError error={error} />
      {!items.length && (
        <EmptyState description="No proposal or LoI requests." />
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
                <dt>Requested</dt>
                <dd>
                  {date(p.requested_on)} · {isoWeek(String(p.requested_on))}
                </dd>
              </div>
              <div>
                <dt>Sent</dt>
                <dd>{p.sent_at ? date(p.sent_at, true) : "Pending"}</dd>
              </div>
            </dl>
            {p.notes && <p>{p.notes}</p>}
            {p.file_id && (
              <a
                className="text-button"
                href={`/api/v1/drive/files/${p.file_id}/download`}
              >
                {p.file_name || "Download attachment"}
              </a>
            )}
            {busy === p.id && (
              <p role="status">
                {progress ? `Uploading ${progress}%` : "Saving..."}
              </p>
            )}
            {writable && p.status === "Draft" && (
              <div className="inline-actions">
                <Button
                  variant="secondary"
                  disabled={!!busy}
                  onClick={() => setEditing(p)}
                >
                  Edit
                </Button>
                <label className="button secondary upload-control">
                  {p.file_id ? "Replace File" : "Upload File"}
                  <Input
                    aria-label={`${p.kind} attachment`}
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
                  Mark Sent
                </Button>
                <Button
                  variant="ghost"
                  disabled={!!busy}
                  onClick={() => command(p, "cancel")}
                >
                  Cancel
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
            toast("Request saved.");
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
      current?.requested_on?.slice(0, 10) || today(),
    ),
    [notes, setNotes] = useState(current?.notes || ""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  return (
    <Modal
      title={current ? "Edit Request" : "New Proposal / LoI"}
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
          Type
          <Select
            aria-label="Document type"
            value={kind}
            onChange={(e) => setKind(e.target.value)}
          >
            <option>Proposal</option>
            <option>LoI</option>
          </Select>
        </label>
        <label>
          Request Date
          <Input
            aria-label="Request date"
            type="date"
            value={requestedOn}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label>
          Notes
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <div className="dialog-footer">
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button busy={busy}>Save Request</Button>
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
          ? "Manager SQL forecast confirmed."
          : "Lead SQL check confirmed.",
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
          <h4>SQL Qualification</h4>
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
                  ? "⚠ Punishment Tracker"
                  : "✓ Healthy (0 Rotten)"}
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
            <strong>{String(r.data.funnel || "Prospect")}</strong> (req.{" "}
            <code>Decision</code>)
          </div>
          <div>
            {sqlEval.checks.stageMinimumProposalSent ? "✓" : "✗"} Stage:{" "}
            <strong>{r.status}</strong> (min. <code>Proposal Sent</code>)
          </div>
          <div>
            {sqlEval.checks.assignedSalesperson ? "✓" : "✗"} Owner:{" "}
            <strong>{r.owner_name}</strong>
          </div>
          <div>
            {sqlEval.checks.handoverAccepted ? "✓" : "✗"} Handover:{" "}
            <strong>{String(r.data.handoverStatus || "Belum")}</strong> (min.{" "}
            <code>Partial</code>)
          </div>
          <div>
            {sqlEval.checks.fieldsComplete ? "✓" : "✗"} Required Fields:{" "}
            <strong>
              {sqlEval.checks.fieldsComplete
                ? "Complete"
                : `Missing ${sqlEval.missingFields.join(", ")}`}
            </strong>
          </div>
          <div>
            {sqlEval.checks.idealHealthAndSla ? "✓" : "✗"} Health:{" "}
            <strong>
              {r.health?.rotten
                ? `Rotten (${r.health.rotten_days}d)`
                : "Healthy"}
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
              Manager Forecast:{" "}
              <strong>
                {r.data.sqlManagerConfirmedAt
                  ? `✓ ${r.data.sqlManagerConfirmedBy || "Manager"} (${date(String(r.data.sqlManagerConfirmedAt), true)})`
                  : "Pending"}
              </strong>
            </span>
            <span>
              Lead Check:{" "}
              <strong>
                {r.data.sqlLeadConfirmedAt
                  ? `✓ ${r.data.sqlLeadConfirmedBy || "Lead"} (${date(String(r.data.sqlLeadConfirmedAt), true)})`
                  : "Pending"}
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
                  ? "✓ Reconfirm Forecast"
                  : "Confirm Forecast"}
              </Button>
            )}
            {user && ["Lead", "Manager"].includes(user.role) && (
              <Button
                variant="secondary"
                busy={confirmBusy === "lead"}
                onClick={() => confirmSql("lead")}
              >
                {r.data.sqlLeadConfirmedAt
                  ? "✓ Reconfirm Next Action"
                  : "Confirm Next Action"}
              </Button>
            )}
          </div>
        </div>
      </div>
      <h3>CL Handover</h3>
      <dl className="compact-data">
        <div>
          <dt>Current Status</dt>
          <dd>{String(r.data.handoverStatus || "Belum")}</dd>
        </div>
        <div>
          <dt>Assigned CL</dt>
          <dd>{String(r.data.closerName || "Unassigned")}</dd>
        </div>
        <div>
          <dt>Last Handover</dt>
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
              toast("Handover saved.");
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
            Handover Status
            <Select
              aria-label="Handover status"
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
              Assigned CL
              <Select
                aria-label="Assigned CL"
                value={closer}
                onChange={(e) => setCloser(e.target.value)}
              >
                <option value="">Select active CL</option>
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
            Notes
            <textarea
              aria-label="Handover notes"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <Button busy={busy}>Save Handover</Button>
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
