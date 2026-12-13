import { CalendarIntegration, FonnteIntegration } from "./project-panels";
import { Stat } from "./stat";
import { Input, Select } from "./controls";
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Search,
  Plus,
  Check,
  ShieldCheck,
  Settings2,
  History,
  ArrowRight,
  Copy,
  Cloud,
  ExternalLink,
  Users,
  Activity,
  AlertTriangle,
  HardDrive,
  Clock,
  Sparkles,
  Trash2,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { api, post, date, ApiError } from "./api";
import {
  Button,
  Badge,
  StatusBadge,
  Avatar,
  Modal,
  FormError,
  ErrorPanel,
  EmptyState,
  Skeleton,
  useToast,
} from "./ui";
import {
  ROLES,
  canAdmin,
  canFinance,
  canWriteModule,
} from "../shared/permissions";
import { useAuth } from "./auth";
import { SETTING_GROUPS, type SettingDefinition } from "../shared/settings";
import { ImportButton } from "./imports";
import { BackupsPanel } from "./backups";

export function AdminOverview() {
  const { user } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [seedBusy, setSeedBusy] = useState(false);
  const q = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: () => api("/api/v1/admin/overview"),
  });
  async function handleSeed(clear = false) {
    setSeedBusy(true);
    try {
      const res = await api("/api/v1/admin/seed-dummy", {
        method: clear ? "DELETE" : "POST",
      });
      if (clear) {
        toast(`Cleared ${res.deleted || 0} dummy records.`);
      } else if (res.alreadySeeded) {
        toast("Dummy data is already loaded.");
      } else {
        toast(`Loaded ${res.created || 0} dummy records across 4 weeks.`);
      }
      await qc.invalidateQueries();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setSeedBusy(false);
    }
  }
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">ADMIN CONSOLE</span>
          <h1>Admin Console</h1>
        </div>
        <Badge tone="success">
          <ShieldCheck size={13} /> 2FA Enforced
        </Badge>
      </div>
      {q.isPending ? (
        <Skeleton />
      ) : q.error ? (
        <ErrorPanel error={q.error} retry={() => q.refetch()} />
      ) : (
        <>
          <div className="stats-grid">
            <Stat
              icon={Users}
              value={q.data.users}
              label="Active Users"
              note="Workspace"
            />
            <Stat
              icon={Activity}
              value={q.data.actions}
              label="Logged Actions"
              note="Last 24h"
            />
            <Stat
              icon={AlertTriangle}
              value={q.data.errors}
              label="Failed / Denied"
              note="Last 24h"
            />
            <Stat
              icon={HardDrive}
              value={q.data.files}
              label="Drive Files"
              note="Linked metadata"
            />
          </div>
          <div className="admin-shortcuts">
            {[
              [
                "/admin/users",
                "Users & Teams",
                "Accounts, roles, and permissions.",
                Users,
              ],
              [
                "/admin/configuration",
                "Configuration",
                "Module settings and integrations.",
                Settings2,
              ],
              [
                "/admin/logs",
                "Activity Logs",
                "Audit trail and system events.",
                History,
              ],
              [
                "/admin/usage",
                "Active Usage",
                "Active user duration and daily history.",
                Clock,
              ],
            ].map(([url, title, description, Icon]: any) => (
              <Link key={url} to={url} className="panel">
                <Icon size={24} />
                <h3>{title}</h3>
                <p>{description}</p>
                <ArrowRight size={18} />
              </Link>
            ))}
          </div>
          {user && ["Lead", "Manager"].includes(user.role) && (
            <section className="panel" style={{ marginTop: 18 }}>
              <div className="section-heading">
                <div>
                  <span className="section-kicker">TESTING & VISUALS</span>
                  <h2>Dummy Data (4 Weeks)</h2>
                  <small className="muted">
                    Populate Outbound, All Leads, Potential (Stagnant, Rotten, SLA
                    overdue, incomplete, split-week, Deal/Lost/Rejected/Moved),
                    Deals, Receivables, Documents, and Notifications.
                  </small>
                </div>
                <div className="inline-actions" style={{ gap: 8 }}>
                  <Button
                    type="button"
                    busy={seedBusy}
                    onClick={() => handleSeed(false)}
                  >
                    Load Dummy Data
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    busy={seedBusy}
                    onClick={() => handleSeed(true)}
                  >
                    Clear Dummy Data
                  </Button>
                </div>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function formatActiveDuration(seconds: number) {
  const s = Math.max(0, Math.round(seconds || 0));
  if (s === 0) return "0m";
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const remS = s % 60;
  if (m < 60) return remS > 0 ? `${m}m ${remS}s` : `${m}m`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return remM > 0 ? `${h}h ${remM}m` : `${h}h`;
}

export function UsagePage() {
  const [days, setDays] = useState("14"),
    [userFilter, setUserFilter] = useState("");
  const q = useQuery({
    queryKey: ["admin", "usage", days, userFilter],
    refetchInterval: 30_000,
    queryFn: () =>
      api(
        `/api/v1/admin/usage?${new URLSearchParams({
          days,
          ...(userFilter ? { userId: userFilter } : {}),
        })}`,
      ),
  });
  const users: any[] = q.data?.users || [];
  const history: any[] = q.data?.history || [];
  const totalTodaySeconds = users.reduce(
    (acc, u) => acc + Number(u.today_seconds || 0),
    0,
  );
  const totalPeriodSeconds = users.reduce(
    (acc, u) => acc + Number(u.period_seconds || 0),
    0,
  );
  const totalInteractions = users.reduce(
    (acc, u) => acc + Number(u.period_interactions || 0),
    0,
  );
  const activeTodayUsers = users.filter(
    (u) => Number(u.today_seconds || 0) > 0,
  ).length;

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">USAGE TELEMETRY</span>
          <h1>Active Usage</h1>
        </div>
        <Badge tone="success">
          <Clock size={13} /> 15s Active Window
        </Badge>
      </div>

      {q.isPending ? (
        <Skeleton />
      ) : q.error ? (
        <ErrorPanel error={q.error} retry={() => q.refetch()} />
      ) : (
        <>
          <div className="stats-grid">
            <Stat
              icon={Clock}
              value={formatActiveDuration(totalTodaySeconds)}
              label="Active Today"
              note={`${activeTodayUsers} active user(s)`}
            />
            <Stat
              icon={Activity}
              value={formatActiveDuration(totalPeriodSeconds)}
              label={`Active (${days}d)`}
              note="Team total"
            />
            <Stat
              icon={Sparkles}
              value={totalInteractions.toLocaleString("en-US")}
              label={`Interactions (${days}d)`}
              note="Recorded events"
            />
            <Stat
              icon={Users}
              value={users.length}
              label="Monitored Users"
              note={`Timezone: ${q.data.timezone}`}
            />
          </div>

          <section className="table-panel" style={{ marginBottom: 24 }}>
            <div className="table-toolbar">
              <strong>Active Duration by User</strong>
              <div className="table-tools">
                <Select
                  aria-label="Filter user"
                  value={userFilter}
                  onChange={(e) => setUserFilter(e.target.value)}
                >
                  <option value="">All users</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role})
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label="Date range"
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                >
                  <option value="7">Last 7 days</option>
                  <option value="14">Last 14 days</option>
                  <option value="30">Last 30 days</option>
                  <option value="60">Last 60 days</option>
                  <option value="90">Last 90 days</option>
                </Select>
              </div>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Today</th>
                    <th>Interactions Today</th>
                    <th>Last 7d</th>
                    <th>Total ({days}d)</th>
                    <th>Daily Avg</th>
                    <th>Last Active</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const avgSec =
                      u.active_days > 0
                        ? Math.round(u.period_seconds / u.active_days)
                        : 0;
                    return (
                      <tr key={u.id}>
                        <td>
                          <span className="owner-cell">
                            <Avatar name={u.name} small />
                            <span>
                              <strong>{u.name}</strong>
                              <small className="cell-subtext">
                                @{u.username}
                              </small>
                            </span>
                          </span>
                        </td>
                        <td>
                          <Badge>{u.role}</Badge>
                        </td>
                        <td>
                          <Badge tone={u.today_seconds > 0 ? "success" : ""}>
                            {formatActiveDuration(u.today_seconds)}
                          </Badge>
                        </td>
                        <td>
                          {Number(u.today_interactions || 0).toLocaleString(
                            "en-US",
                          )}
                        </td>
                        <td>{formatActiveDuration(u.week_seconds)}</td>
                        <td>
                          <strong>
                            {formatActiveDuration(u.period_seconds)}
                          </strong>
                          <small className="cell-subtext">
                            {u.active_days} active day(s)
                          </small>
                        </td>
                        <td>{formatActiveDuration(avgSec)}/d</td>
                        <td>
                          {u.last_active_at
                            ? date(u.last_active_at, true)
                            : "Never"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="table-panel">
            <div className="table-toolbar">
              <strong>Daily Activity Log</strong>
              <Badge>{history.length} entries</Badge>
            </div>
            {history.length === 0 ? (
              <EmptyState description="No usage records for this filter." />
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>User</th>
                      <th>Role</th>
                      <th>Active Time</th>
                      <th>Interactions</th>
                      <th>First Seen</th>
                      <th>Last Seen</th>
                      <th>Modules</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h) => {
                      const breakdown = Object.entries(
                        (h.module_breakdown || {}) as Record<string, number>,
                      )
                        .sort((a, b) => Number(b[1]) - Number(a[1]))
                        .map(
                          ([mod, sec]) =>
                            `${mod}: ${formatActiveDuration(Number(sec))}`,
                        )
                        .join(" · ");
                      return (
                        <tr key={`${h.user_id}:${h.usage_day}`}>
                          <td className="nowrap">
                            <strong>{date(h.usage_day)}</strong>
                          </td>
                          <td>
                            <strong>{h.name}</strong>
                            <small className="cell-subtext">
                              @{h.username}
                            </small>
                          </td>
                          <td>
                            <Badge>{h.role}</Badge>
                          </td>
                          <td>
                            <Badge tone="success">
                              {formatActiveDuration(h.active_seconds)}
                            </Badge>
                          </td>
                          <td>
                            {Number(h.interaction_count || 0).toLocaleString(
                              "en-US",
                            )}
                          </td>
                          <td className="nowrap">
                            {date(h.first_active_at, true)}
                          </td>
                          <td className="nowrap">
                            {date(h.last_active_at, true)}
                          </td>
                          <td>
                            <small className="muted">
                              {breakdown || "dashboard"}
                            </small>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export function UsersPage() {
  const q = useQuery({
      queryKey: ["admin", "users"],
      queryFn: () => api("/api/v1/admin/users"),
    }),
    client = useQueryClient(),
    toast = useToast();
  const [create, setCreate] = useState(false),
    [selected, setSelected] = useState<any>(null),
    [link, setLink] = useState(""),
    [role, setRole] = useState(""),
    [active, setActive] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const [search, setSearch] = useState(""),
    [roleFilter, setRoleFilter] = useState(""),
    [typeFilter, setTypeFilter] = useState(""),
    [order, setOrder] = useState("name"),
    [userPage, setUserPage] = useState(1);
  const visibleUsers = (q.data?.items || [])
    .filter(
      (u: any) =>
        (!roleFilter || u.role === roleFilter) &&
        (!typeFilter || u.account_type === typeFilter) &&
        `${u.name} ${u.username} ${u.email || ""} ${u.mentor_name || ""}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a: any, b: any) =>
      String(a[order] || "").localeCompare(String(b[order] || "")),
    );
  async function change(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      if (
        selected.account_type === "intern" &&
        !Number.isFinite(new Date(selected.access_expires_at).getTime())
      )
        throw new Error("Intern access expiration date is required.");
      await api(`/api/v1/admin/users/${selected.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          role,
          active,
          name: selected.name,
          username: selected.username,
          email: selected.email || null,
          ...(selected.account_type === "intern"
            ? {
                mentorId: selected.mentor_id,
                accessExpiresAt: new Date(
                  selected.access_expires_at,
                ).toISOString(),
              }
            : {}),
        }),
      });
      client.invalidateQueries({ queryKey: ["admin", "users"] });
      client.invalidateQueries({ queryKey: ["catalog"] });
      toast("User access updated.");
      setSelected(null);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  async function reset(id: string) {
    setBusy(true);
    try {
      const r = await post(`/api/v1/admin/users/${id}/reset`);
      setLink(r.activationUrl);
      toast("Password reset link generated.");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">ADMIN CONSOLE</span>
          <h1>Users & Teams</h1>
        </div>
        <Button onClick={() => setCreate(true)}>
          <Plus size={16} /> Invite User
        </Button>
      </div>
      <section className="table-panel">
        <div className="table-toolbar">
          <Input
            aria-label="Search users"
            placeholder="Search name, username, mentor..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setUserPage(1);
            }}
          />
          <Select
            aria-label="Filter by role"
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setUserPage(1);
            }}
          >
            <option value="">All roles</option>
            {ROLES.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </Select>
          <Select
            aria-label="Filter by account type"
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setUserPage(1);
            }}
          >
            <option value="">All types</option>
            <option value="permanent">Permanent</option>
            <option value="intern">Intern</option>
          </Select>
          <Select
            aria-label="Sort users"
            value={order}
            onChange={(e) => {
              setOrder(e.target.value);
              setUserPage(1);
            }}
          >
            <option value="name">Name A–Z</option>
            <option value="username">Username A–Z</option>
            <option value="role">Role A–Z</option>
          </Select>
        </div>
        {q.isPending ? (
          <Skeleton />
        ) : q.error ? (
          <ErrorPanel error={q.error} retry={() => q.refetch()} />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Username</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>MFA</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleUsers
                  .slice((userPage - 1) * 20, userPage * 20)
                  .map((u: any) => (
                    <tr key={u.id}>
                      <td>
                        <span className="owner-cell">
                          <Avatar name={u.name} />
                          <strong>{u.name}</strong>
                        </span>
                        {u.account_type === "intern" && (
                          <small className="cell-subtext">
                            Intern · {u.mentor_name || "No mentor"} · expires{" "}
                            {date(u.access_expires_at, true)}
                          </small>
                        )}
                      </td>
                      <td>{u.username}</td>
                      <td>
                        <Badge>{u.role}</Badge>
                      </td>
                      <td>
                        <Badge tone={u.active ? "success" : ""}>
                          {u.access_expires_at &&
                          new Date(u.access_expires_at).getTime() <= Date.now()
                            ? "Expired"
                            : u.active
                              ? "Active"
                              : "Inactive"}
                        </Badge>
                      </td>
                      <td>
                        {u.mfa_enabled ? (
                          <Badge tone="success">Enabled</Badge>
                        ) : (
                          "Disabled"
                        )}
                      </td>
                      <td>
                        <div className="inline-actions">
                          <Button
                            variant="ghost"
                            onClick={() => {
                              setSelected(u);
                              setRole(u.role);
                              setActive(u.active);
                              setError(undefined);
                            }}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="ghost"
                            disabled={busy}
                            onClick={() => reset(u.id)}
                          >
                            Reset
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                {!visibleUsers.length && (
                  <tr>
                    <td colSpan={6}>
                      <EmptyState description="No matching users." />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <div className="table-footer">
          <span>
            {visibleUsers.length} users · Page {userPage}
          </span>
          <div>
            <Button
              variant="ghost"
              disabled={userPage === 1}
              onClick={() => setUserPage(userPage - 1)}
            >
              Prev
            </Button>
            <Button
              variant="ghost"
              disabled={userPage * 20 >= visibleUsers.length}
              onClick={() => setUserPage(userPage + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      </section>
      <RoleMatrix />
      {create && (
        <InviteModal
          close={() => setCreate(false)}
          done={(url) => {
            setCreate(false);
            setLink(url);
            client.invalidateQueries({ queryKey: ["admin", "users"] });
            client.invalidateQueries({ queryKey: ["catalog"] });
          }}
        />
      )}
      {selected && (
        <Modal
          title={`Edit ${selected.name}`}
          onClose={() => setSelected(null)}
        >
          <form noValidate onSubmit={change} className="action-form">
            <FormError error={error} />
            <label>
              Full Name
              <Input
                aria-label="Full name"
                value={selected.name}
                onChange={(e) =>
                  setSelected((v: any) => ({ ...v, name: e.target.value }))
                }
              />
            </label>
            <label>
              Username
              <Input
                aria-label="Username"
                value={selected.username}
                onChange={(e) =>
                  setSelected((v: any) => ({ ...v, username: e.target.value }))
                }
              />
            </label>
            <label>
              Email (optional)
              <Input
                type="email"
                aria-label="Email"
                value={selected.email || ""}
                onChange={(e) =>
                  setSelected((v: any) => ({ ...v, email: e.target.value }))
                }
              />
            </label>
            {selected.account_type === "intern" && (
              <>
                <label>
                  Mentor
                  <Select
                    aria-label="Mentor"
                    value={selected.mentor_id || ""}
                    onChange={(e) =>
                      setSelected((v: any) => ({
                        ...v,
                        mentor_id: e.target.value,
                      }))
                    }
                  >
                    {q.data.items
                      .filter(
                        (u: any) =>
                          u.active &&
                          u.account_type === "permanent" &&
                          ["CL", "BD", "Lead", "Manager"].includes(u.role),
                      )
                      .map((u: any) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                  </Select>
                </label>
                <label>
                  Access Expires
                  <Input
                    aria-label="Access expiration"
                    type="datetime-local"
                    value={(() => {
                      const d = new Date(selected.access_expires_at);
                      if (!Number.isFinite(d.getTime())) return "";
                      return new Date(
                        d.getTime() - d.getTimezoneOffset() * 60000,
                      )
                        .toISOString()
                        .slice(0, 16);
                    })()}
                    onChange={(e) =>
                      setSelected((v: any) => ({
                        ...v,
                        access_expires_at: e.target.value,
                      }))
                    }
                  />
                </label>
              </>
            )}
            <label>
              Role
              <Select value={role} onChange={(e) => setRole(e.target.value)}>
                {(selected.account_type === "intern"
                  ? ["QL", "CL", "BD"]
                  : ROLES
                ).map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </Select>
            </label>
            <label className="checkbox-label">
              <Input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
              />{" "}
              Active account
            </label>
            <div className="dialog-footer">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setSelected(null)}
              >
                Cancel
              </Button>
              <Button busy={busy}>Save</Button>
            </div>
          </form>
        </Modal>
      )}
      {link && (
        <Modal
          title="Activation / Reset Link"
          description="One-time link. Share securely with the account owner."
          onClose={() => setLink("")}
        >
          <div className="action-form">
            <textarea
              readOnly
              rows={3}
              value={link}
              aria-label="Activation link"
            />
            <Button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link);
                  toast("Link copied.");
                } catch {
                  toast("Failed to copy link.", true);
                }
              }}
            >
              <Copy size={16} />
              Copy Link
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function InviteModal({
  close,
  done,
}: {
  close: () => void;
  done: (url: string) => void;
}) {
  const [values, setValues] = useState({
      name: "",
      username: "",
      email: "",
      role: "QL",
      accountType: "permanent",
      mentorId: "",
      accessExpiresAt: "",
    }),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const people = useQuery({
    queryKey: ["admin", "users"],
    queryFn: () => api("/api/v1/admin/users"),
  });
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const { email, mentorId, accessExpiresAt, ...rest } = values;
      const r = await post("/api/v1/admin/users", {
        ...rest,
        ...(email ? { email } : {}),
        ...(values.accountType === "intern"
          ? {
              mentorId,
              accessExpiresAt: accessExpiresAt
                ? new Date(accessExpiresAt).toISOString()
                : undefined,
            }
          : {}),
      });
      done(r.activationUrl);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Invite User" onClose={close}>
      <form noValidate onSubmit={submit} className="action-form">
        <FormError error={error} />
        <label>
          Account Type
          <Select
            aria-label="Account type"
            value={values.accountType}
            onChange={(e) =>
              setValues((v) => ({
                ...v,
                accountType: e.target.value,
                role: e.target.value === "intern" ? "QL" : v.role,
              }))
            }
          >
            <option value="permanent">Permanent</option>
            <option value="intern">Intern (Temporary)</option>
          </Select>
        </label>
        {[
          ["name", "Full Name"],
          ["username", "Username"],
          ["email", "Email (optional)"],
        ].map(([k, l]) => (
          <label key={k}>
            {l}
            <Input
              required={k !== "email"}
              type={k === "email" ? "email" : "text"}
              value={(values as any)[k]}
              onChange={(e) => setValues({ ...values, [k]: e.target.value })}
            />
          </label>
        ))}
        <label>
          Role
          <Select
            value={values.role}
            onChange={(e) => setValues({ ...values, role: e.target.value })}
          >
            {(values.accountType === "intern" ? ["QL", "CL", "BD"] : ROLES).map(
              (r) => (
                <option key={r}>{r}</option>
              ),
            )}
          </Select>
        </label>
        {values.accountType === "intern" && (
          <>
            <label>
              Mentor
              <Select
                aria-label="Intern mentor"
                value={values.mentorId}
                onChange={(e) =>
                  setValues((v) => ({ ...v, mentorId: e.target.value }))
                }
              >
                <option value="">Select active mentor</option>
                {(people.data?.items || [])
                  .filter(
                    (u: any) =>
                      u.active &&
                      u.account_type === "permanent" &&
                      ["CL", "BD", "Lead", "Manager"].includes(u.role),
                  )
                  .map((u: any) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
              </Select>
            </label>
            <label>
              Access Expires
              <Input
                aria-label="Intern access expiration"
                type="datetime-local"
                value={values.accessExpiresAt}
                onChange={(e) =>
                  setValues((v) => ({ ...v, accessExpiresAt: e.target.value }))
                }
              />
            </label>
          </>
        )}
        <div className="dialog-footer">
          <Button variant="secondary" type="button" onClick={close}>
            Cancel
          </Button>
          <Button busy={busy}>Create Invite</Button>
        </div>
      </form>
    </Modal>
  );
}

function RoleMatrix() {
  return (
    <section className="panel role-matrix">
      <h2>Role Permissions</h2>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Role</th>
              <th>Read & Export</th>
              <th>Create / Edit / Delete</th>
              <th>Receivables & Docs</th>
              <th>Admin Console</th>
            </tr>
          </thead>
          <tbody>
            {ROLES.map((r) => (
              <tr key={r}>
                <td>
                  <Badge>{r}</Badge>
                </td>
                <td>
                  <Check size={17} />
                </td>
                <td>
                  {canWriteModule(r, "leads") ? (
                    <Check size={17} />
                  ) : (
                    <span className="muted">Read-only</span>
                  )}
                </td>
                <td>
                  {canFinance(r) ? (
                    <Check size={17} />
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
                <td>
                  {canAdmin(r) ? (
                    <Check size={17} />
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ConfigurationPage() {
  const q = useQuery({
      queryKey: ["admin", "settings"],
      queryFn: () => api("/api/v1/admin/settings"),
    }),
    client = useQueryClient(),
    toast = useToast();
  const [group, setGroup] = useState<string>("General"),
    [search, setSearch] = useState(""),
    [selected, setSelected] = useState<any>(null),
    [history, setHistory] = useState<string | null>(null),
    [connecting, setConnecting] = useState(false);
  const drive = useQuery({
    queryKey: ["drive"],
    queryFn: () => api("/api/v1/drive/status"),
  });
  async function connect() {
    setConnecting(true);
    try {
      const r = await api("/api/v1/drive/connect");
      window.location.assign(r.url);
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setConnecting(false);
    }
  }
  const defs = (q.data?.definitions || []).filter((d: SettingDefinition) =>
    search
      ? `${d.label} ${d.description} ${d.group}`
          .toLowerCase()
          .includes(search.toLowerCase())
      : d.group === group,
  );
  const isIntegrations = group === "Integrasi" || group === "Integrations";
  const isNotifications = group === "Notifikasi" || group === "Notifications";
  const isOperations = group === "Operasional" || group === "Operations";
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">ADMIN CONSOLE</span>
          <h1>Configuration</h1>
        </div>
        <div className="table-tools">
          <ImportButton module="configuration" />
          <Badge>
            <History size={13} /> Versioned
          </Badge>
        </div>
      </div>
      {isIntegrations && (
        <>
          <CalendarIntegration />
          <FonnteIntegration />
        </>
      )}
      {isNotifications && <FonnteIntegration />}
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Setting groups">
          <div className="search-field">
            <Search size={16} />
            <Input
              aria-label="Search settings"
              placeholder="Search settings..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {SETTING_GROUPS.map((g) => (
            <button
              className={group === g && !search ? "active" : ""}
              key={g}
              onClick={() => {
                setGroup(g);
                setSearch("");
              }}
            >
              {g}
              <ArrowRight size={13} />
            </button>
          ))}
        </nav>
        <div className="settings-body">
          {q.isPending ? (
            <Skeleton />
          ) : q.error ? (
            <ErrorPanel error={q.error} retry={() => q.refetch()} />
          ) : (
            <>
              <div className="settings-section-heading">
                <span className="eyebrow">WORKSPACE SETTINGS</span>
                <h2>{search ? "Search Results" : group}</h2>
              </div>
              {defs.length === 0 && (
                <EmptyState description="No matching settings." />
              )}
              {defs.map((d: SettingDefinition) => {
                const state = q.data.values[d.key];
                return (
                  <div className="setting-row" key={d.key}>
                    <div>
                      <h3>{d.label}</h3>
                      <p>{d.description}</p>
                      <small>
                        {d.key} · v{state.version}
                      </small>
                    </div>
                    <div className="setting-value">
                      <span>
                        {Array.isArray(state.value)
                          ? `${state.value.length} items`
                          : typeof state.value === "boolean"
                            ? state.value
                              ? "Enabled"
                              : "Disabled"
                            : String(state.value)}
                      </span>
                      {Array.isArray(state.value) && state.value.length > 0 && (
                        <small className="muted" style={{ maxWidth: 260, textAlign: "right" }}>
                          {state.value.slice(0, 3).join(", ")}
                          {state.value.length > 3 ? "…" : ""}
                        </small>
                      )}
                      <div className="inline-actions">
                        <Button
                          variant="ghost"
                          onClick={() => setHistory(d.key)}
                          aria-label={`History for ${d.label}`}
                        >
                          <History size={15} />
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() =>
                            setSelected({ definition: d, ...state })
                          }
                          disabled={d.key === "integrations.storage"}
                        >
                          Edit
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
              {(isOperations || search.toLowerCase().includes("backup")) && (
                <BackupsPanel />
              )}
              {(isIntegrations || search.toLowerCase().includes("drive")) && (
                <div className="integration-card">
                  <div className="integration-brand">
                    <Cloud size={28} />
                    <div>
                      <h3>Google Drive</h3>
                    </div>
                    <Badge tone={drive.data?.connected ? "success" : "warning"}>
                      {drive.data?.connected ? "Connected" : "Disconnected"}
                    </Badge>
                  </div>
                  {!drive.data?.configured && (
                    <div className="callout warning">
                      <div>
                        <strong>OAuth not configured</strong>
                        <p>
                          Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and
                          redirect URI in server environment.
                        </p>
                      </div>
                    </div>
                  )}
                  <Button
                    busy={connecting}
                    disabled={!drive.data?.configured}
                    onClick={connect}
                  >
                    Connect Google Drive <ExternalLink size={16} />
                  </Button>
                  {drive.data?.tlsDevelopmentOnly && (
                    <p className="small muted">
                      Non-TLS database connection (development only).
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
      {selected && (
        <SettingEditor
          setting={selected}
          close={() => setSelected(null)}
          done={() => {
            setSelected(null);
            client.invalidateQueries({ queryKey: ["admin", "settings"] });
            client.invalidateQueries({ queryKey: ["catalog"] });
            toast("Setting saved.");
          }}
        />
      )}
      {history && (
        <SettingHistory
          settingKey={history}
          close={() => setHistory(null)}
          restore={(value: any) => {
            const definition = q.data.definitions.find(
              (d: any) => d.key === history,
            );
            setSelected({ definition, ...q.data.values[history], value });
            setHistory(null);
          }}
        />
      )}
    </div>
  );
}

function SettingEditor({
  setting,
  close,
  done,
}: {
  setting: any;
  close: () => void;
  done: () => void;
}) {
  const d = setting.definition as SettingDefinition;
  const isSourceMap = d.key === "master.sourceDirections";
  const [value, setValue] = useState<any>(
      d.kind === "list"
        ? (setting.value as string[])
        : setting.value,
    ),
    [bulkMode, setBulkMode] = useState(false),
    [bulkText, setBulkText] = useState(
      d.kind === "list" ? (setting.value as string[]).join("\n") : "",
    ),
    [newItem, setNewItem] = useState(""),
    [newDir, setNewDir] = useState<"Inbound" | "Outbound" | "Retensi">(
      "Inbound",
    ),
    [listSearch, setListSearch] = useState(""),
    [reason, setReason] = useState("Updated via Settings"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();

  const listItems: string[] =
    d.kind === "list"
      ? bulkMode
        ? bulkText
            .split("\n")
            .map((v) => v.trim())
            .filter(Boolean)
        : (value as string[])
      : [];

  const parsed =
    d.kind === "list"
      ? listItems
      : d.kind === "number"
        ? Number(value)
        : value;

  function addListItem() {
    const trimmed = newItem.trim();
    if (!trimmed) return;
    const entry = isSourceMap ? `${trimmed}|${newDir}` : trimmed;
    const current = [...listItems];
    if (isSourceMap) {
      const existingIdx = current.findIndex(
        (x) =>
          x.slice(0, x.lastIndexOf("|")).trim().toLowerCase() ===
          trimmed.toLowerCase(),
      );
      if (existingIdx >= 0) current[existingIdx] = entry;
      else current.unshift(entry);
    } else if (!current.includes(entry)) {
      current.unshift(entry);
    }
    setValue(current);
    setBulkText(current.join("\n"));
    setNewItem("");
  }

  function updateListItem(idx: number, nextVal: string) {
    const current = [...listItems];
    current[idx] = nextVal;
    setValue(current);
    setBulkText(current.join("\n"));
  }

  function removeListItem(idx: number) {
    const current = listItems.filter((_, i) => i !== idx);
    setValue(current);
    setBulkText(current.join("\n"));
  }

  function moveListItem(idx: number, delta: -1 | 1) {
    const target = idx + delta;
    if (target < 0 || target >= listItems.length) return;
    const current = [...listItems];
    const [item] = current.splice(idx, 1);
    current.splice(target, 0, item);
    setValue(current);
    setBulkText(current.join("\n"));
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await post(`/api/v1/admin/settings/${encodeURIComponent(d.key)}`, {
        value: parsed,
        version: setting.version,
        reason: reason.trim() || "Updated via Settings",
      });
      done();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      wide={d.kind === "list"}
      title={d.label}
      description={`${d.group} · v${setting.version} → v${setting.version + 1}`}
      onClose={close}
    >
      <form
        noValidate
        onSubmit={save}
        className="action-form"
        style={{ display: "flex", flexDirection: "column", gap: 14 }}
      >
        <FormError error={error} />
        {d.description && (
          <p className="muted small" style={{ margin: 0 }}>
            {d.description}
          </p>
        )}

        {d.kind === "list" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
              }}
            >
              <strong style={{ fontSize: 13 }}>
                Options ({listItems.length})
              </strong>
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  if (!bulkMode) setBulkText(listItems.join("\n"));
                  else setValue(listItems);
                  setBulkMode((v) => !v);
                }}
              >
                {bulkMode ? "Switch to Visual Editor" : "Bulk Edit (Text)"}
              </button>
            </div>

            {bulkMode ? (
              <textarea
                rows={10}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder="One item per line"
              />
            ) : (
              <>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <Input
                    aria-label="Add new option"
                    placeholder={
                      isSourceMap
                        ? "Source name (e.g. TikTok Ads)"
                        : "Add new option…"
                    }
                    style={{ flex: 1 }}
                    value={newItem}
                    onChange={(e) => setNewItem(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addListItem();
                      }
                    }}
                  />
                  {isSourceMap && (
                    <Select
                      aria-label="Direction"
                      value={newDir}
                      onChange={(e) => setNewDir(e.target.value as any)}
                    >
                      <option value="Inbound">Inbound</option>
                      <option value="Outbound">Outbound</option>
                      <option value="Retensi">Retensi</option>
                    </Select>
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    style={{ flexShrink: 0 }}
                    disabled={!newItem.trim()}
                    onClick={addListItem}
                  >
                    <Plus size={14} /> Add
                  </Button>
                </div>

                {listItems.length > 8 && (
                  <Input
                    aria-label="Filter options"
                    placeholder="Filter options…"
                    value={listSearch}
                    onChange={(e) => setListSearch(e.target.value)}
                  />
                )}

                <div
                  style={{
                    maxHeight: 300,
                    overflowY: "auto",
                    border: "1px solid var(--line)",
                    borderRadius: 10,
                    padding: 8,
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  {listItems.length === 0 ? (
                    <p className="muted small" style={{ margin: 8 }}>
                      No items yet. Add one above.
                    </p>
                  ) : (
                    listItems.map((item, idx) => {
                      if (
                        listSearch.trim() &&
                        !item
                          .toLowerCase()
                          .includes(listSearch.trim().toLowerCase())
                      )
                        return null;
                      if (isSourceMap) {
                        const sep = item.lastIndexOf("|");
                        const srcName = sep >= 0 ? item.slice(0, sep) : item;
                        const dirVal =
                          sep >= 0 ? item.slice(sep + 1) : "Inbound";
                        return (
                          <div
                            key={`${idx}-${srcName}`}
                            style={{
                              display: "flex",
                              gap: 6,
                              alignItems: "center",
                            }}
                          >
                            <Input
                              aria-label={`Source ${idx + 1}`}
                              style={{ flex: 1 }}
                              value={srcName}
                              onChange={(e) =>
                                updateListItem(
                                  idx,
                                  `${e.target.value}|${dirVal}`,
                                )
                              }
                            />
                            <Select
                              aria-label={`Direction ${idx + 1}`}
                              value={dirVal}
                              onChange={(e) =>
                                updateListItem(
                                  idx,
                                  `${srcName}|${e.target.value}`,
                                )
                              }
                            >
                              <option value="Inbound">Inbound</option>
                              <option value="Outbound">Outbound</option>
                              <option value="Retensi">Retensi</option>
                            </Select>
                            <button
                              type="button"
                              className="icon-button"
                              aria-label="Remove item"
                              onClick={() => removeListItem(idx)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        );
                      }
                      return (
                        <div
                          key={idx}
                          style={{
                            display: "flex",
                            gap: 6,
                            alignItems: "center",
                          }}
                        >
                          <Input
                            aria-label={`Option ${idx + 1}`}
                            style={{ flex: 1 }}
                            value={item}
                            onChange={(e) =>
                              updateListItem(idx, e.target.value)
                            }
                          />
                          <button
                            type="button"
                            className="icon-button"
                            aria-label="Move up"
                            disabled={idx === 0}
                            onClick={() => moveListItem(idx, -1)}
                          >
                            <ArrowUp size={14} />
                          </button>
                          <button
                            type="button"
                            className="icon-button"
                            aria-label="Move down"
                            disabled={idx === listItems.length - 1}
                            onClick={() => moveListItem(idx, 1)}
                          >
                            <ArrowDown size={14} />
                          </button>
                          <button
                            type="button"
                            className="icon-button"
                            aria-label="Remove item"
                            onClick={() => removeListItem(idx)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        ) : (
          <label
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 6,
              margin: 0,
            }}
          >
            Value
            {d.kind === "boolean" ? (
              <Select
                value={String(value)}
                onChange={(e) => setValue(e.target.value === "true")}
              >
                <option value="true">Enabled</option>
                <option value="false">Disabled</option>
              </Select>
            ) : d.kind === "select" ? (
              <Select value={value} onChange={(e) => setValue(e.target.value)}>
                {d.options?.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </Select>
            ) : (
              <Input
                type={d.kind === "number" ? "number" : "text"}
                required
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            )}
          </label>
        )}

        <label
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 6,
            margin: 0,
          }}
        >
          Change Reason
          <Input
            required
            minLength={5}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <div className="dialog-footer">
          <Button type="button" variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button busy={busy}>
            Save <Check size={15} />
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function SettingHistory({
  settingKey,
  close,
  restore,
}: {
  settingKey: string;
  close: () => void;
  restore: (value: unknown) => void;
}) {
  const q = useQuery({
    queryKey: ["admin", "setting-history", settingKey],
    queryFn: () =>
      api(`/api/v1/admin/settings/${encodeURIComponent(settingKey)}/history`),
  });
  return (
    <Modal title="Version History" description={settingKey} onClose={close}>
      {q.isPending ? (
        <Skeleton />
      ) : q.error ? (
        <ErrorPanel error={q.error} />
      ) : q.data.items.length === 0 ? (
        <EmptyState description="No history. Using default value." />
      ) : (
        <div className="history-list">
          {q.data.items.map((item: any) => (
            <div key={item.id}>
              <div>
                <Badge>v{item.version}</Badge>
                <small>
                  {item.actor_name} · {date(item.created_at, true)}
                </small>
              </div>
              <p>{item.reason}</p>
              <pre>{JSON.stringify(item.value, null, 2)}</pre>
              <Button variant="secondary" onClick={() => restore(item.value)}>
                Restore
              </Button>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

export function LogsPage() {
  const [module, setModule] = useState(""),
    [result, setResult] = useState(""),
    [page, setPage] = useState(1),
    [selected, setSelected] = useState<any>(null);
  const [search, setSearch] = useState(""),
    [actor, setActor] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [direction, setDirection] = useState("desc");
  const users = useQuery({
    queryKey: ["admin", "users"],
    queryFn: () => api("/api/v1/admin/users"),
  });
  const q = useQuery({
    queryKey: [
      "admin",
      "logs",
      module,
      result,
      page,
      search,
      actor,
      from,
      to,
      direction,
    ],
    queryFn: () =>
      api(
        `/api/v1/admin/logs?${new URLSearchParams({ module, result, page: String(page), q: search, actor, from, to, direction })}`,
      ),
    placeholderData: (previous) => previous,
  });
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">ADMIN CONSOLE</span>
          <h1>Activity Logs</h1>
        </div>
        <Badge>
          <ShieldCheck size={13} /> Append-only
        </Badge>
      </div>
      <section className="table-panel">
        <div className="table-toolbar">
          <div className="inline-actions">
            <Input
              aria-label="Search logs"
              placeholder="Search action, actor, request..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            <Select
              aria-label="Filter by actor"
              value={actor}
              onChange={(e) => {
                setActor(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All actors</option>
              {(users.data?.items || []).map((u: any) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
            <Input
              aria-label="Start date"
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
            <Input
              aria-label="End date"
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
            <Select
              aria-label="Sort order"
              value={direction}
              onChange={(e) => {
                setDirection(e.target.value);
                setPage(1);
              }}
            >
              <option value="desc">Newest first</option>
              <option value="asc">Oldest first</option>
            </Select>
            <Select
              aria-label="Filter by module"
              value={module}
              onChange={(e) => {
                setModule(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All modules</option>
              {[
                "auth",
                "leads",
                "outbound",
                "potential",
                "tracking",
                "ideation",
                "bd",
                "documents",
                "deals",
                "deal-admin",
                "receivables",
                "configuration",
                "users",
                "files",
                "integrations",
                "admin",
              ].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </Select>
            <Select
              aria-label="Filter by result"
              value={result}
              onChange={(e) => {
                setResult(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All results</option>
              {["success", "failed", "denied"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </Select>
          </div>
          <span className="muted small">{q.data?.total || 0} events</span>
        </div>
        {q.isPending ? (
          <Skeleton />
        ) : q.error ? (
          <ErrorPanel error={q.error} retry={() => q.refetch()} />
        ) : q.data.items.length === 0 ? (
          <EmptyState description="No logs found." />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Actor</th>
                  <th>Action / Module</th>
                  <th>Result</th>
                  <th>Source</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {q.data.items.map((log: any) => (
                  <tr key={log.id} onClick={() => setSelected(log)}>
                    <td className="nowrap">{date(log.created_at, true)}</td>
                    <td>
                      <strong>{log.actor_name || "System"}</strong>
                      <small className="cell-subtext">
                        {log.actor_role || "—"}
                      </small>
                    </td>
                    <td>
                      <button
                        className="text-button"
                        onClick={() => setSelected(log)}
                      >
                        {log.action}
                      </button>
                      <small className="cell-subtext">{log.module}</small>
                    </td>
                    <td>
                      <Badge
                        tone={
                          log.result === "success"
                            ? "success"
                            : log.result === "denied"
                              ? "warning"
                              : "danger"
                        }
                      >
                        {log.result}
                      </Badge>
                    </td>
                    <td>{log.source}</td>
                    <td>
                      <ArrowRight size={15} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="table-footer">
          <span>Page {page}</span>
          <div>
            <Button
              variant="ghost"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              Prev
            </Button>
            <Button
              variant="ghost"
              disabled={page * 50 >= (q.data?.total || 0)}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      </section>
      {selected && (
        <Modal
          title={selected.action}
          description={`${selected.module} · ${date(selected.created_at, true)}`}
          onClose={() => setSelected(null)}
        >
          <div className="action-form">
            <dl className="record-data">
              {[
                ["Actor", selected.actor_name || "System"],
                ["Role", selected.actor_role],
                ["Result", selected.result],
                ["Target", selected.target_id],
                ["Request ID", selected.request_id],
                ["Source", selected.source],
              ].map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{value || "—"}</dd>
                </div>
              ))}
            </dl>
            <h3>Details</h3>
            <pre className="json-detail">
              {JSON.stringify(selected.detail, null, 2)}
            </pre>
          </div>
        </Modal>
      )}
    </div>
  );
}
