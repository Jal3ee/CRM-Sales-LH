import { Input, Select } from "./controls";
import React, { useState, useEffect, useRef, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import * as Icons from "lucide-react";
import { MODULES, getModule, type RecordItem } from "../shared/modules";
import { canAdmin, canAccessModule } from "../shared/permissions";
import { api, post, money, date, ApiError } from "./api";
import {
  ToastProvider,
  ConfirmProvider,
  Button,
  Badge,
  Avatar,
  StatusBadge,
  EmptyState,
  ErrorPanel,
  Skeleton,
  Modal,
  useToast,
  useDebounce,
} from "./ui";
import {
  AuthProvider,
  useAuth,
  Protected,
  Brand,
  LoginPage,
  ActivationPage,
  ForgotPassword,
  MfaPage,
  clearSession,
} from "./auth";
import { ModulePage, GlobalRecordDrawer, useCatalog } from "./records";

import { Stat } from "./stat";
import { PipelinePage } from "./pipeline";
const ReportsPage = React.lazy(() =>
  import("./reports").then((m) => ({ default: m.ReportsPage })),
);
const AdminOverview = React.lazy(() =>
  import("./admin").then((m) => ({ default: m.AdminOverview })),
);
const UsersPage = React.lazy(() =>
  import("./admin").then((m) => ({ default: m.UsersPage })),
);
const ConfigurationPage = React.lazy(() =>
  import("./admin").then((m) => ({ default: m.ConfigurationPage })),
);
const LogsPage = React.lazy(() =>
  import("./admin").then((m) => ({ default: m.LogsPage })),
);
const UsagePage = React.lazy(() =>
  import("./admin").then((m) => ({ default: m.UsagePage })),
);

import "@fontsource-variable/source-sans-3";
import "./styles.css";
import "./operations.css";
import "./bento.css";
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, error) =>
        !(
          error instanceof ApiError &&
          [401, 403, 404, 422].includes(error.status)
        ) && count < 1,
      refetchOnWindowFocus: true,
      staleTime: 15_000,
    },
  },
});
const MODULE_ICONS: Record<
  string,
  React.ComponentType<{ size?: number; strokeWidth?: number }>
> = {
  Building2: Icons.Building2,
  Send: Icons.Send,
  Kanban: Icons.Kanban,
  ListChecks: Icons.ListChecks,
  Lightbulb: Icons.Lightbulb,
  Handshake: Icons.Handshake,
  Files: Icons.Files,
  BadgeCheck: Icons.BadgeCheck,
  ClipboardCheck: Icons.ClipboardCheck,
  Wallet: Icons.Wallet,
};
class ErrorBoundary extends React.Component<
  { children: ReactNode },
  { error: boolean }
> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    return this.state.error ? (
      <div className="center-screen">
        <Brand />
        <h1>Halaman belum dapat dibuka</h1>
        <p>Halaman belum dapat dibuka. Muat ulang untuk mencoba kembali.</p>
        <Button onClick={() => window.location.reload()}>Muat ulang</Button>
      </div>
    ) : (
      this.props.children
    );
  }
}
function Shell() {
  const { user } = useAuth(),
    location = useLocation(),
    navigate = useNavigate(),
    client = useQueryClient(),
    toast = useToast();
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem("crm-sidebar-collapsed") === "true",
  );
  const [compact, setCompact] = useState(
    () => window.matchMedia("(max-width: 1023px)").matches,
  );
  useEffect(() => {
    const media = window.matchMedia("(max-width: 1023px)");
    const sync = () => setCompact(media.matches);
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  const sidebarFocus = useRef(false);
  useEffect(() => {
    if (!sidebarFocus.current) return;
    document
      .getElementById(collapsed ? "show-sidebar" : "hide-sidebar")
      ?.focus();
    sidebarFocus.current = false;
  }, [collapsed]);
  function toggleSidebar(value: boolean) {
    sidebarFocus.current = true;
    setCollapsed(value);
    localStorage.setItem("crm-sidebar-collapsed", String(value));
  }
  const [menu, setMenu] = useState(false),
    [search, setSearch] = useState(false),
    [notifications, setNotifications] = useState(false),
    [profile, setProfile] = useState(false),
    [online, setOnline] = useState(navigator.onLine),
    [theme, setTheme] = useState(localStorage.getItem("crm-theme") || "system");
  const catalog = useCatalog();
  useEffect(() => {
    if (catalog.data?.workspaceName)
      document.title = `${catalog.data.workspaceName} · Sales`;
    if (catalog.data?.defaultTheme && !localStorage.getItem("crm-theme"))
      setTheme(catalog.data.defaultTheme);
  }, [catalog.data?.workspaceName, catalog.data?.defaultTheme]);
  const inbox = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api("/api/v1/notifications"),
    refetchInterval: 120_000,
    refetchIntervalInBackground: false,
  });
  useEffect(() => {
    const mq = matchMedia("(prefers-color-scheme:dark)");
    function sync() {
      document.documentElement.dataset.theme =
        theme === "system" ? (mq.matches ? "dark" : "light") : theme;
    }
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, [theme]);
  useEffect(() => {
    const on = () => setOnline(true),
      off = () => setOnline(false),
      key = (e: KeyboardEvent) => {
        if ((e.metaKey || e.ctrlKey) && e.key === "k") {
          e.preventDefault();
          setSearch(true);
        }
      };
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      window.removeEventListener("keydown", key);
    };
  }, []);
  useEffect(() => {
    setMenu(false);
    setProfile(false);
    post("/api/v1/client-actions", {
      action: "page.view",
      module: location.pathname.split("/")[1] || "dashboard",
    }).catch(() => {});
  }, [location.pathname]);
  const currentModuleRef = useRef("dashboard");
  useEffect(() => {
    currentModuleRef.current = location.pathname.split("/")[1] || "dashboard";
  }, [location.pathname]);
  useEffect(() => {
    let lastMovementAt = Date.now(),
      pendingSeconds = 0,
      pendingInteractions = 1,
      lastEventCountedAt = 0;
    const onActivity = () => {
      const now = Date.now();
      lastMovementAt = now;
      if (now - lastEventCountedAt >= 600) {
        pendingInteractions++;
        lastEventCountedAt = now;
      }
    };
    const events = [
      "mousemove",
      "mousedown",
      "keydown",
      "scroll",
      "touchstart",
      "pointerdown",
    ] as const;
    for (const ev of events)
      window.addEventListener(ev, onActivity, { passive: true, capture: true });

    const flush = () => {
      if (pendingSeconds <= 0) return;
      const activeSeconds = Math.min(60, pendingSeconds);
      const interactions = Math.min(500, Math.max(1, pendingInteractions));
      pendingSeconds = 0;
      pendingInteractions = 0;
      post("/api/v1/usage/heartbeat", {
        activeSeconds,
        interactions,
        module: currentModuleRef.current || "dashboard",
      }).catch(() => {});
    };

    const tick = setInterval(() => {
      const now = Date.now();
      if (
        document.visibilityState === "visible" &&
        now - lastMovementAt <= 15_000
      ) {
        pendingSeconds++;
      }
      if (pendingSeconds >= 15) flush();
    }, 1000);

    const onVisibility = () => {
      if (document.visibilityState !== "visible") flush();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisibility);
      for (const ev of events)
        window.removeEventListener(ev, onActivity, { capture: true } as any);
      flush();
    };
  }, []);
  const current = MODULES.find((m) => location.pathname === `/${m.key}`),
    admin = location.pathname.startsWith("/admin"),
    name = admin
      ? "Admin Console"
      : current?.label ||
        (
          {
            "/": "Beranda",
            "/reports": "Laporan",
            "/profile/security": "Keamanan akun",
          } as Record<string, string>
        )[location.pathname] ||
        "Workspace";
  async function logout() {
    try {
      await post("/api/auth/logout");
      clearSession(client);
      navigate("/login");
    } catch (e) {
      toast((e as Error).message, true);
    }
  }
  function changeTheme(value: string) {
    setTheme(value);
    localStorage.setItem("crm-theme", value);
    post("/api/v1/client-actions", {
      action: "theme.change",
      module: "appearance",
    }).catch(() => {});
  }
  async function read(n: any) {
    try {
      await post(`/api/v1/notifications/${n.id}/read`);
      client.invalidateQueries({ queryKey: ["notifications"] });
      setNotifications(false);
      if (n.record_id) navigate(`/${n.type}?record=${n.record_id}`);
    } catch (e) {
      toast((e as Error).message, true);
    }
  }
  const count = inbox.data?.items?.filter((n: any) => !n.read_at).length || 0;
  return (
    <div className={`app-layout ${collapsed ? "sidebar-collapsed" : ""}`}>
      <a className="skip-link" href="#main-content">
        Lewati ke konten utama
      </a>
      {menu && (
        <button
          className="nav-scrim"
          aria-label="Tutup navigasi"
          onClick={() => setMenu(false)}
        />
      )}
      <aside
        id="workspace-sidebar"
        inert={compact ? !menu : collapsed}
        className={`sidebar ${menu ? "open" : ""}`}
      >
        <div className="sidebar-brand">
          <button
            id="hide-sidebar"
            className="icon-button sidebar-hide"
            aria-label="Sembunyikan sidebar"
            aria-controls="workspace-sidebar"
            aria-expanded
            onClick={() => toggleSidebar(true)}
          >
            <Icons.ChevronLeft size={18} />
          </button>
          <Brand />
          <span className="workspace-label">
            SALES WORKSPACE <span>2026</span>
          </span>
        </div>
        <nav aria-label="Navigasi utama">
          <NavLink end to="/" className="nav-link">
            <Icons.LayoutDashboard size={18} />
            <span>Beranda</span>
          </NavLink>
          {["AKUISISI", "PIPELINE", "KOLABORASI", "DEAL & OPERASI"].map(
            (group) => (
              <div className="nav-group" key={group}>
                <span className="nav-group-label">{group}</span>
                {MODULES.filter(
                  (m) =>
                    m.eyebrow === group &&
                    canAccessModule(user!.role, m.key) &&
                    !(
                      user?.accountType === "intern" &&
                      ["deals", "deal-admin", "receivables"].includes(m.key)
                    ),
                ).map((m) => {
                  const Icon = MODULE_ICONS[m.icon] || Icons.Folder;
                  return (
                    <NavLink key={m.key} to={`/${m.key}`} className="nav-link">
                      <Icon size={18} strokeWidth={1.6} />
                      <span>{m.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            ),
          )}
          <div className="nav-group">
            <span className="nav-group-label">INSIGHT</span>
            <NavLink to="/reports" className="nav-link">
              <Icons.ChartNoAxesCombined size={18} />
              <span>Laporan</span>
            </NavLink>
          </div>
          {canAdmin(user!.role) && (
            <div className="nav-group">
              <span className="nav-group-label">KELOLA WORKSPACE</span>
              <NavLink to="/admin/overview" className="nav-link">
                <Icons.ShieldCheck size={18} />
                <span>Admin Console</span>
              </NavLink>
              <NavLink to="/admin/configuration" className="nav-link">
                <Icons.Settings2 size={18} />
                <span>Pengaturan</span>
              </NavLink>
              <NavLink to="/admin/users" className="nav-link">
                <Icons.Users size={18} />
                <span>Users & Teams</span>
              </NavLink>
              <NavLink to="/admin/logs" className="nav-link">
                <Icons.History size={18} />
                <span>Activity Logs</span>
              </NavLink>
              <NavLink to="/admin/usage" className="nav-link">
                <Icons.Clock size={18} />
                <span>Durasi Aktif & QoL</span>
              </NavLink>
            </div>
          )}
        </nav>
        <div className="sidebar-bottom">
          <span className="drive-sidebar">
            <Icons.Cloud size={16} /> Google Drive storage
          </span>
          <div className="sidebar-user">
            <Avatar name={user!.name} />
            <span>
              <strong>{user!.name}</strong>
              <small>{user!.role} · Workspace internal</small>
            </span>
            <button
              className="icon-button"
              aria-label="Menu akun"
              onClick={() => setProfile(!profile)}
            >
              <Icons.ChevronsUpDown size={16} />
            </button>
          </div>
        </div>
      </aside>
      <div className="main-layout">
        <header className="topbar">
          <div className="breadcrumbs">
            {collapsed && (
              <button
                id="show-sidebar"
                className="icon-button sidebar-show"
                aria-label="Tampilkan sidebar"
                aria-controls="workspace-sidebar"
                aria-expanded={false}
                onClick={() => toggleSidebar(false)}
              >
                <Icons.ChevronRight size={20} />
              </button>
            )}
            <button
              className="icon-button mobile-menu"
              aria-label="Buka navigasi"
              onClick={() => setMenu(!menu)}
            >
              <Icons.Menu size={20} />
            </button>
            <span>{catalog.data?.workspaceName || "Workspace"}</span>
            <Icons.ChevronRight size={14} />
            <strong>{name}</strong>
          </div>
          <div className="topbar-actions">
            <button className="top-search" onClick={() => setSearch(true)}>
              <Icons.Search size={16} />
              <span>Cari apa saja…</span>
              <kbd>⌘ K</kbd>
            </button>
            <span className="topbar-separator" />
            <button
              className="icon-button"
              aria-label="Ganti tema"
              title="Ganti tema"
              onClick={() =>
                changeTheme(
                  theme === "light"
                    ? "dark"
                    : theme === "dark"
                      ? "system"
                      : "light",
                )
              }
            >
              {theme === "dark" ? (
                <Icons.Moon size={18} />
              ) : theme === "system" ? (
                <Icons.Monitor size={18} />
              ) : (
                <Icons.Sun size={18} />
              )}
            </button>
            <button
              className="icon-button notification-trigger"
              aria-label={`Notifikasi, ${count} belum dibaca`}
              aria-expanded={notifications}
              onClick={() => {
                setNotifications(!notifications);
                setProfile(false);
              }}
            >
              <Icons.Bell size={19} />
              {count > 0 && <span />}
            </button>
            <button
              className="profile-trigger"
              onClick={() => {
                setProfile(!profile);
                setNotifications(false);
              }}
              aria-label="Menu profil"
            >
              <Avatar name={user!.name} small />
            </button>
          </div>
          {notifications && (
            <div className="notification-panel panel">
              <h3>
                Notifikasi <Badge>{count} baru</Badge>
              </h3>
              {inbox.isPending ? (
                <Skeleton rows={3} />
              ) : inbox.error ? (
                <ErrorPanel error={inbox.error} retry={() => inbox.refetch()} />
              ) : !inbox.data.items.length ? (
                <EmptyState
                  title="Semua tenang"
                  description="Assignment dan pembaruan pekerjaan akan muncul di sini."
                />
              ) : (
                inbox.data.items.map((n: any) => (
                  <button
                    className={`notification-item ${!n.read_at ? "unread" : ""}`}
                    key={n.id}
                    onClick={() => read(n)}
                  >
                    <strong>{n.title}</strong>
                    <p>{n.body}</p>
                    <small>{date(n.created_at, true)}</small>
                  </button>
                ))
              )}
            </div>
          )}
          {profile && (
            <div className="profile-menu panel">
              <strong>{user!.name}</strong>
              <small>
                @{(user as any).username} · {user!.role}
              </small>
              <Link to="/profile/security" onClick={() => setProfile(false)}>
                <Icons.LockKeyhole size={16} /> Keamanan akun
              </Link>
              <div className="theme-selector">
                {[
                  ["light", Icons.Sun],
                  ["dark", Icons.Moon],
                  ["system", Icons.Monitor],
                ].map(([v, Icon]: any) => (
                  <button
                    key={v}
                    className={theme === v ? "active" : ""}
                    aria-label={`Tema ${v}`}
                    onClick={() => changeTheme(v)}
                  >
                    <Icon size={16} />
                  </button>
                ))}
              </div>
              <button onClick={logout}>
                <Icons.LogOut size={16} /> Keluar
              </button>
            </div>
          )}
        </header>
        {!online && (
          <div className="offline-banner" role="status">
            <Icons.WifiOff size={16} /> Koneksi terputus. Perubahan belum
            tersimpan.
          </div>
        )}
        <main id="main-content" tabIndex={-1}>
          {user?.accountType === "intern" && (
            <div className="intern-banner" role="status">
              Akun magang · akses terbatas pada data sendiri · berakhir{" "}
              {date(user.accessExpiresAt, true)}
            </div>
          )}
          <Outlet />
        </main>
        <footer className="app-footer">
          <span>CRM Sales LH</span>
          <span>Asia/Makassar · Data & aktivitas terhubung</span>
        </footer>
      </div>
      {search && <GlobalSearch close={() => setSearch(false)} />}
      <GlobalRecordDrawer />
    </div>
  );
}
function Dashboard() {
  const { user } = useAuth(),
    navigate = useNavigate();
  const q = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api("/api/v1/dashboard"),
  });
  const dateText = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Makassar",
  }).format(new Date());
  const summary = q.data;
  return (
    <div className="page dashboard-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">RUANG KERJA TIM</span>
          <h1>
            Selamat datang, {user?.name.split(" ")[0]}
            <span className="greeting-dot">.</span>
          </h1>
          <p>Setiap hubungan punya langkah berikutnya. Mulai dari sini.</p>
        </div>
        <div className="date-label">
          <Icons.CalendarDays size={16} />
          {dateText}
        </div>
      </div>
      {q.isPending ? (
        <Skeleton rows={7} />
      ) : q.error ? (
        <ErrorPanel error={q.error} retry={() => q.refetch()} />
      ) : (
        <>
          <div className="stats-grid">
            <Stat
              icon={Icons.Building2}
              value={summary.counts.leads || 0}
              label="Seluruh lead"
              note="Direktori hubungan tim"
            />
            <Stat
              icon={Icons.Kanban}
              value={summary.counts.potential || 0}
              label="Potential"
              note="Peluang terhubung"
            />
            <Stat
              icon={Icons.BadgeCheck}
              value={money(summary.wonValue)}
              label="Nilai kesepakatan"
              note={`${summary.counts.deals || 0} deal tercatat`}
            />
            {summary.receivables !== null ? (
              <Stat
                icon={Icons.Wallet}
                value={money(summary.receivables)}
                label="Saldo piutang"
                note="Tagihan terbit, setelah pembayaran"
              />
            ) : (
              <Stat
                icon={Icons.Files}
                value={summary.counts.documents || 0}
                label="Request dokumen"
                note="Kolaborasi bersama tim"
              />
            )}
          </div>
          <div className="dashboard-grid">
            <section className="table-panel action-queue">
              <div className="section-heading">
                <div>
                  <span className="section-kicker">
                    <span className="live-dot" /> PRIORITAS TIM
                  </span>
                  <h2>Langkah berikutnya</h2>
                </div>
                <Link to="/tracking">
                  Lihat tracking <Icons.ArrowUpRight size={14} />
                </Link>
              </div>
              {summary.pending.length === 0 ? (
                <EmptyState
                  title="Ruang untuk peluang baru"
                  description="Belum ada tindak lanjut. Tambahkan lead pertama, lalu kembangkan menjadi Potential."
                  action={
                    <Button onClick={() => navigate("/leads")}>
                      <Icons.Plus size={16} /> Buka All Leads
                    </Button>
                  }
                />
              ) : (
                <div className="queue-list">
                  {summary.pending.map((r: RecordItem) => (
                    <Link to={`/${r.type}?record=${r.id}`} key={r.id}>
                      <span className="queue-icon">
                        {r.type === "documents" ? (
                          <Icons.FileText size={18} />
                        ) : (
                          <Icons.ArrowUpRight size={18} />
                        )}
                      </span>
                      <div>
                        <strong>{r.company}</strong>
                        <p>{String(r.data.nextAction || r.title)}</p>
                        <small>
                          {r.owner_name} · {r.code}
                        </small>
                      </div>
                      <span>
                        <StatusBadge status={r.status} />
                        <small>{date(r.due_on)}</small>
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </section>
            <section className="panel team-activity">
              <div className="section-heading">
                <h2>Aktivitas terbaru</h2>
                <Icons.Activity size={18} />
              </div>
              {!summary.recent.length ? (
                <div className="quiet-state">
                  <span className="activity-art">
                    <Icons.Sprout size={40} strokeWidth={1.2} />
                  </span>
                  <p>
                    Awal yang baik dimulai
                    <br />
                    dari satu percakapan.
                  </p>
                  <small>Aktivitas tim akan tampil di sini.</small>
                </div>
              ) : (
                <div className="timeline">
                  {summary.recent.map((e: any) => (
                    <Link
                      className="timeline-item"
                      key={e.id}
                      to={`/${e.type}?record=${e.record_id}`}
                    >
                      <span className="timeline-mark">
                        <Icons.Check size={11} />
                      </span>
                      <div>
                        <strong>{e.summary}</strong>
                        <p>
                          {e.actor_name || "Sistem"} · {e.code}
                        </p>
                        <small>{date(e.created_at, true)}</small>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>
            <section className="panel pipeline-summary">
              <div className="section-heading">
                <div>
                  <h2>Alur kerja, satu sumber data</h2>
                  <p>
                    Dari akuisisi hingga kesepakatan, semuanya tetap terhubung.
                  </p>
                </div>
                <Icons.GitBranch size={21} />
              </div>
              <div className="flow-overview">
                {[
                  ["leads", "All Leads", Icons.Building2],
                  ["potential", "Potential", Icons.Kanban],
                  ["documents", "Dokumen", Icons.Files],
                  ["deals", "Sales Deal", Icons.BadgeCheck],
                ].map(([key, label, Icon]: any, i) => (
                  <React.Fragment key={key}>
                    {i > 0 && (
                      <Icons.ArrowRight size={18} className="flow-arrow" />
                    )}
                    <Link to={`/${key}`}>
                      <span>
                        <Icon size={20} />
                      </span>
                      <strong>{summary.counts[key] || 0}</strong>
                      <small>{label}</small>
                    </Link>
                  </React.Fragment>
                ))}
              </div>
            </section>
            <section className="panel storage-summary">
              <div className="section-heading">
                <h2>Penyimpanan workspace</h2>
                <Icons.Cloud size={21} />
              </div>
              <div className="storage-detail">
                <span className="cloud-mark">
                  <Icons.Cloud size={30} />
                </span>
                <div>
                  <strong>Google Drive</strong>
                  <p>Dokumen, deck, bukti, dan ekspor.</p>
                  <Badge tone={summary.drive.connected ? "success" : "warning"}>
                    {summary.drive.connected
                      ? "Terhubung"
                      : "Menunggu koneksi OAuth aplikasi"}
                  </Badge>
                </div>
              </div>
              {canAdmin(user!.role) && (
                <Link className="text-link" to="/admin/configuration">
                  Kelola integrasi <Icons.ArrowUpRight size={14} />
                </Link>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
function GlobalSearch({ close }: { close: () => void }) {
  const [value, setValue] = useState(""),
    q = useDebounce(value),
    navigate = useNavigate();
  const result = useQuery({
    queryKey: ["search", q],
    queryFn: () => api(`/api/v1/search?q=${encodeURIComponent(q)}`),
    enabled: q.trim().length >= 2,
  });
  return (
    <Modal title="Cari di workspace" onClose={close}>
      <div className="global-search">
        <div className="search-field">
          <Icons.Search size={20} />
          <Input
            aria-label="Pencarian global"
            autoFocus
            placeholder="Perusahaan, proyek, atau kode…"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </div>
        {q.length < 2 ? (
          <p className="muted">
            Ketik minimal 2 karakter. Hasil mengikuti hak aksesmu.
          </p>
        ) : result.isPending ? (
          <Skeleton rows={3} />
        ) : result.error ? (
          <ErrorPanel error={result.error} />
        ) : !result.data.items.length ? (
          <EmptyState
            title="Belum ditemukan"
            description="Coba nama perusahaan atau kode proyek yang lain."
          />
        ) : (
          <div className="search-results">
            {result.data.items.map((r: RecordItem) => (
              <button
                key={r.id}
                onClick={() => {
                  close();
                  navigate(`/${r.type}?record=${r.id}`);
                }}
              >
                <span>
                  <strong>{r.title}</strong>
                  <small>
                    {getModule(r.type)?.label} · {r.code} · {r.company}
                  </small>
                </span>
                <Icons.ArrowUpRight size={16} />
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
function SecurityPage() {
  const [currentPassword, setCurrent] = useState(""),
    [password, setPassword] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const toast = useToast(),
    client = useQueryClient(),
    navigate = useNavigate(),
    { user } = useAuth();
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await post("/api/auth/password", { currentPassword, password });
      clearSession(client);
      toast("Password diperbarui. Masuk kembali untuk melanjutkan.");
      navigate("/login");
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">PROFIL</span>
          <h1>Keamanan akun</h1>
          <p>Pengaturan keamanan untuk akunmu sendiri.</p>
        </div>
      </div>
      <section className="panel security-form">
        <h2>Ganti password</h2>
        <p className="muted">
          Semua sesi akan dicabut setelah password diganti.
        </p>
        <form noValidate onSubmit={save}>
          {!!error && <ErrorPanel error={error} />}
          <label>
            Password saat ini
            <Input
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </label>
          <label>
            Password baru
            <Input
              type="password"
              autoComplete="new-password"
              required
              minLength={12}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <Button busy={busy}>Simpan password</Button>
        </form>
        {canAdmin(user!.role) && (
          <div className="security-mfa">
            <h3>Verifikasi dua langkah</h3>
            <p>
              {user!.mfaEnabled
                ? "Authenticator telah diaktifkan."
                : "Authenticator diperlukan untuk mengakses console."}
            </p>
            <Link className="button secondary" to="/mfa">
              {user!.mfaEnabled
                ? "Verifikasi ulang MFA"
                : "Setup authenticator"}
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
function NotFound() {
  return (
    <div className="page">
      <EmptyState
        title="Halaman tidak ditemukan"
        description="Tautan mungkin berubah atau halaman sudah tidak tersedia."
        action={
          <Link className="button" to="/">
            Kembali ke beranda
          </Link>
        }
      />
    </div>
  );
}
function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <ConfirmProvider>
            <BrowserRouter>
              <AuthProvider>
                <React.Suspense
                  fallback={
                    <div
                      className="page"
                      role="status"
                      aria-label="Memuat halaman"
                    >
                      <Skeleton />
                    </div>
                  }
                >
                  <Routes>
                    <Route path="/login" element={<LoginPage />} />
                    <Route
                      path="/intern/login"
                      element={<LoginPage intern />}
                    />
                    <Route path="/admin/login" element={<LoginPage admin />} />
                    <Route path="/activate" element={<ActivationPage />} />
                    <Route
                      path="/reset-password"
                      element={<ActivationPage />}
                    />
                    <Route
                      path="/forgot-password"
                      element={<ForgotPassword />}
                    />
                    <Route
                      path="/mfa"
                      element={
                        <Protected>
                          <MfaPage />
                        </Protected>
                      }
                    />
                    <Route
                      element={
                        <Protected>
                          <Shell />
                        </Protected>
                      }
                    >
                      <Route index element={<Dashboard />} />
                      {MODULES.map((m) => (
                        <Route
                          key={m.key}
                          path={m.key}
                          element={
                            m.key === "tracking" ? (
                              <PipelinePage />
                            ) : (
                              <ModulePage key={m.key} module={m} />
                            )
                          }
                        />
                      ))}
                      <Route path="reports" element={<ReportsPage />} />
                      <Route
                        path="profile/security"
                        element={<SecurityPage />}
                      />
                      <Route
                        path="admin"
                        element={
                          <Protected admin>
                            <Outlet />
                          </Protected>
                        }
                      >
                        <Route index element={<AdminOverview />} />
                        <Route path="overview" element={<AdminOverview />} />
                        <Route path="users" element={<UsersPage />} />
                        <Route
                          path="configuration"
                          element={<ConfigurationPage />}
                        />
                        <Route path="logs" element={<LogsPage />} />
                        <Route path="usage" element={<UsagePage />} />
                      </Route>
                      <Route path="*" element={<NotFound />} />
                    </Route>
                  </Routes>
                </React.Suspense>
              </AuthProvider>
            </BrowserRouter>
          </ConfirmProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
const crmRootWindow = window as typeof window & {
  __crmReactRoot?: ReturnType<typeof createRoot>;
};
const crmRoot =
  crmRootWindow.__crmReactRoot || createRoot(document.getElementById("root")!);
crmRootWindow.__crmReactRoot = crmRoot;
crmRoot.render(<App />);
