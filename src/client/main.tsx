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
import { LeadRoutingPage, ParaFilesPage } from "./lead-routing";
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
const AnalyticsPage = React.lazy(() =>
  import("./analytics").then((m) => ({ default: m.AnalyticsPage })),
);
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
        <h1>Something went wrong</h1>
        <Button onClick={() => window.location.reload()}>Reload</Button>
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
  const notifTriggerRef = useRef<HTMLButtonElement>(null);
  const notifPanelRef = useRef<HTMLDivElement>(null);
  const profileTriggerRef = useRef<HTMLButtonElement>(null);
  const profilePanelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!notifications && !profile) return;
    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node | null;
      if (!target) return;
      if (
        notifications &&
        !notifPanelRef.current?.contains(target) &&
        !notifTriggerRef.current?.contains(target)
      ) {
        setNotifications(false);
      }
      if (
        profile &&
        !profilePanelRef.current?.contains(target) &&
        !profileTriggerRef.current?.contains(target)
      ) {
        setProfile(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setNotifications(false);
        setProfile(false);
      }
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [notifications, profile]);
  const catalog = useCatalog();
  useEffect(() => {
    if (catalog.data?.defaultTheme && !localStorage.getItem("crm-theme"))
      setTheme(catalog.data.defaultTheme);
  }, [catalog.data?.defaultTheme]);
  const inbox = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api("/api/v1/notifications"),
    refetchInterval: 10_000,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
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
            "/": "Dashboard",
            "/analytics": "Analytics",
            "/reports": "Reports",
            "/profile/security": "Account Security",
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
  const count =
    typeof inbox.data?.unreadCount === "number"
      ? inbox.data.unreadCount
      : inbox.data?.items?.filter((n: any) => !n.read_at).length || 0;
  useEffect(() => {
    const baseTitle = catalog.data?.workspaceName
      ? `${catalog.data.workspaceName} · Sales`
      : "CRM Sales LH";
    document.title = count > 0 ? `(${count}) ${baseTitle}` : baseTitle;
    const badgeLabel = count > 99 ? "99+" : String(count);
    let link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      document.head.appendChild(link);
    }
    const baseHref = "/assets/relatree-app-icon.png";
    if (count <= 0) {
      link.type = "image/png";
      link.href = baseHref;
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled || !link) return;
      const canvas = document.createElement("canvas");
      canvas.width = 64;
      canvas.height = 64;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, 64, 64);
      ctx.fillStyle = "#dc2626";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3;
      if (badgeLabel.length >= 3) {
        ctx.beginPath();
        ctx.roundRect(18, 2, 44, 34, 17);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.font = "800 18px Arial, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(badgeLabel, 40, 20);
      } else {
        ctx.beginPath();
        ctx.arc(44, 20, 19, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.font = `800 ${badgeLabel.length === 1 ? 26 : 20}px Arial, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(badgeLabel, 44, 21);
      }
      link.type = "image/png";
      link.href = canvas.toDataURL("image/png");
    };
    img.onerror = () => {
      if (cancelled || !link) return;
      link.type = "image/png";
      link.href = baseHref;
    };
    img.src = baseHref;
    return () => {
      cancelled = true;
    };
  }, [catalog.data?.workspaceName, count]);
  const [navTooltip, setNavTooltip] = useState<{ label: string; top: number } | null>(null);
  function handleNavPointer(e: React.SyntheticEvent<HTMLElement>) {
    if (!collapsed) return;
    const target = (e.target as HTMLElement | null)?.closest?.("[data-nav-label]") as HTMLElement | null;
    if (!target) {
      setNavTooltip(null);
      return;
    }
    const rect = target.getBoundingClientRect();
    setNavTooltip({
      label: target.dataset.navLabel || "",
      top: rect.top + rect.height / 2,
    });
  }
  return (
    <div className={`app-layout ${collapsed ? "sidebar-collapsed" : ""}`}>
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      {menu && (
        <button
          className="nav-scrim"
          aria-label="Close navigation"
          onClick={() => setMenu(false)}
        />
      )}
      <aside
        id="workspace-sidebar"
        inert={compact && !menu}
        className={`sidebar ${menu ? "open" : ""}`}
      >
        <div className="sidebar-brand">
          <button
            id={collapsed ? "show-sidebar" : "hide-sidebar"}
            className="sidebar-toggle"
            aria-label={collapsed ? "Expand sidebar" : "Minimize sidebar"}
            data-tooltip={collapsed ? "Expand sidebar" : "Minimize sidebar"}
            data-tooltip-pos="right"
            aria-controls="workspace-sidebar"
            aria-expanded={!collapsed}
            onClick={() => toggleSidebar(!collapsed)}
          >
            {collapsed ? (
              <Icons.ChevronRight size={15} />
            ) : (
              <Icons.ChevronLeft size={15} />
            )}
          </button>
          <Brand compact={collapsed} />
          <span className="workspace-label">
            SALES WORKSPACE <span>2026</span>
          </span>
        </div>
        <nav
          aria-label="Primary navigation"
          onMouseOver={handleNavPointer}
          onMouseLeave={() => setNavTooltip(null)}
          onFocus={handleNavPointer}
          onBlur={() => setNavTooltip(null)}
          onScroll={() => setNavTooltip(null)}
        >
          <NavLink
            end
            to="/"
            className="nav-link"
            data-nav-label="Dashboard"
          >
            <Icons.LayoutDashboard size={18} />
            <span>Dashboard</span>
          </NavLink>
          {["ACQUISITION", "PIPELINE", "COLLABORATION", "DEALS & FINANCE"].map(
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
                    <NavLink
                      key={m.key}
                      to={`/${m.key}`}
                      className="nav-link"
                      data-nav-label={m.label}
                    >
                      <Icon size={18} strokeWidth={1.6} />
                      <span>{m.label}</span>
                    </NavLink>
                  );
                })}
                {group === "ACQUISITION" && (
                  <NavLink
                    to="/routing"
                    className="nav-link"
                    data-nav-label="Lead Routing"
                  >
                    <Icons.GitBranch size={18} strokeWidth={1.6} />
                    <span>Lead Routing</span>
                  </NavLink>
                )}
              </div>
            ),
          )}
          <div className="nav-group">
            <span className="nav-group-label">INSIGHTS</span>
            <NavLink
              to="/files"
              className="nav-link"
              data-nav-label="PARA Files"
            >
              <Icons.FolderKanban size={18} />
              <span>PARA Files</span>
            </NavLink>
            <NavLink
              to="/analytics"
              className="nav-link"
              data-nav-label="Analytics"
            >
              <Icons.BarChart3 size={18} />
              <span>Analytics</span>
            </NavLink>
            <NavLink
              to="/reports"
              className="nav-link"
              data-nav-label="Reports"
            >
              <Icons.ChartNoAxesCombined size={18} />
              <span>Reports</span>
            </NavLink>
          </div>
          {canAdmin(user!.role) && (
            <div className="nav-group">
              <span className="nav-group-label">ADMINISTRATION</span>
              <NavLink
                to="/admin/overview"
                className="nav-link"
                data-nav-label="Admin Console"
              >
                <Icons.ShieldCheck size={18} />
                <span>Admin Console</span>
              </NavLink>
              <NavLink
                to="/admin/configuration"
                className="nav-link"
                data-nav-label="Settings"
              >
                <Icons.Settings2 size={18} />
                <span>Settings</span>
              </NavLink>
              <NavLink
                to="/admin/users"
                className="nav-link"
                data-nav-label="Users & Teams"
              >
                <Icons.Users size={18} />
                <span>Users & Teams</span>
              </NavLink>
              <NavLink
                to="/admin/logs"
                className="nav-link"
                data-nav-label="Activity Logs"
              >
                <Icons.History size={18} />
                <span>Activity Logs</span>
              </NavLink>
              <NavLink
                to="/admin/usage"
                className="nav-link"
                data-nav-label="Usage"
              >
                <Icons.Clock size={18} />
                <span>Usage</span>
              </NavLink>
            </div>
          )}
        </nav>
        <div className="sidebar-bottom">
          <span className="drive-sidebar">
            <Icons.Cloud size={16} /> Google Drive
          </span>
          <div className="sidebar-user">
            <Avatar name={user!.name} />
            <span>
              <strong>{user!.name}</strong>
              <small>{user!.role}</small>
            </span>
            <button
              className="icon-button"
              aria-label="Account menu"
              onClick={() => setProfile(!profile)}
            >
              <Icons.ChevronsUpDown size={16} />
            </button>
          </div>
        </div>
      </aside>
      {collapsed && navTooltip && (
        <div
          className="sidebar-tooltip"
          role="tooltip"
          style={{ top: navTooltip.top }}
        >
          {navTooltip.label}
        </div>
      )}
      <div className="main-layout">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="icon-button mobile-menu"
              aria-label="Open navigation"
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
              <span>Search…</span>
              <kbd>⌘ K</kbd>
            </button>
            <span className="topbar-separator" />
            <button
              className="icon-button"
              aria-label="Toggle theme"
              data-tooltip="Toggle theme"
              data-tooltip-pos="bottom"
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
              ref={notifTriggerRef}
              className="icon-button notification-trigger"
              aria-label={`Notifications, ${count} unread`}
              aria-expanded={notifications}
              onClick={() => {
                setNotifications(!notifications);
                setProfile(false);
              }}
            >
              <Icons.Bell size={19} />
              {count > 0 && (
                <span className="notification-badge">
                  {count > 99 ? "99+" : count}
                </span>
              )}
            </button>
            <button
              ref={profileTriggerRef}
              className="profile-trigger"
              onClick={() => {
                setProfile(!profile);
                setNotifications(false);
              }}
              aria-label="Profile menu"
            >
              <Avatar name={user!.name} small />
            </button>
          </div>
          {notifications && (
            <div ref={notifPanelRef} className="notification-panel panel">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <h3 style={{ margin: 0 }}>
                  Notifications <Badge>{count} new</Badge>
                </h3>
                {count > 0 && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={async () => {
                      try {
                        await post("/api/v1/notifications/read-all");
                        client.invalidateQueries({ queryKey: ["notifications"] });
                      } catch {}
                    }}
                  >
                    Mark all read
                  </button>
                )}
              </div>
              {inbox.isPending ? (
                <Skeleton rows={3} />
              ) : inbox.error ? (
                <ErrorPanel error={inbox.error} retry={() => inbox.refetch()} />
              ) : !inbox.data.items.length ? (
                <EmptyState
                  title="No notifications"
                  description="Assignments and updates appear here."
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
            <div ref={profilePanelRef} className="profile-menu panel">
              <strong>{user!.name}</strong>
              <small>
                @{(user as any).username} · {user!.role}
              </small>
              <Link to="/profile/security" onClick={() => setProfile(false)}>
                <Icons.LockKeyhole size={16} /> Account Security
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
                    aria-label={`Theme: ${v}`}
                    onClick={() => changeTheme(v)}
                  >
                    <Icon size={16} />
                  </button>
                ))}
              </div>
              <button onClick={logout}>
                <Icons.LogOut size={16} /> Sign out
              </button>
            </div>
          )}
        </header>
        {!online && (
          <div className="offline-banner" role="status">
            <Icons.WifiOff size={16} /> Offline. Changes are not saved.
          </div>
        )}
        <main id="main-content" tabIndex={-1}>
          {user?.accountType === "intern" && (
            <div className="intern-banner" role="status">
              Intern account · own records only · expires{" "}
              {date(user.accessExpiresAt, true)}
            </div>
          )}
          <Outlet />
        </main>
        <footer className="app-footer">
          <span>CRM Sales LH</span>
          <span>Asia/Makassar</span>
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
  const dateText = new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Makassar",
  }).format(new Date());
  const summary = q.data;
  return (
    <div className="page dashboard-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">OVERVIEW</span>
          <h1>Dashboard</h1>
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
              label="All Leads"
              note="Active accounts"
            />
            <Stat
              icon={Icons.Kanban}
              value={summary.counts.potential || 0}
              label="Potential"
              note="Open opportunities"
            />
            <Stat
              icon={Icons.BadgeCheck}
              value={money(summary.wonValue)}
              label="Won Value"
              note={`${summary.counts.deals || 0} deals`}
            />
            {summary.receivables !== null ? (
              <Stat
                icon={Icons.Wallet}
                value={money(summary.receivables)}
                label="Receivables"
                note="Outstanding balance"
              />
            ) : (
              <Stat
                icon={Icons.Files}
                value={summary.counts.documents || 0}
                label="Document Requests"
                note="Active requests"
              />
            )}
          </div>
          <div className="dashboard-grid">
            <section className="table-panel action-queue">
              <div className="section-heading">
                <div>
                  <span className="section-kicker">
                    <span className="live-dot" /> ACTION QUEUE
                  </span>
                  <h2>Next Actions</h2>
                </div>
                <Link to="/tracking">
                  Leads Tracking <Icons.ArrowUpRight size={14} />
                </Link>
              </div>
              {summary.pending.length === 0 ? (
                <EmptyState
                  title="No pending actions"
                  description="Add a lead or log a follow-up to get started."
                  action={
                    <Button onClick={() => navigate("/leads")}>
                      <Icons.Plus size={16} /> Open All Leads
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
                <h2>Recent Activity</h2>
                <Icons.Activity size={18} />
              </div>
              {!summary.recent.length ? (
                <div className="quiet-state">
                  <small>No recent activity.</small>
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
                          {e.actor_name || "System"} · {e.code}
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
                  <h2>Pipeline Overview</h2>
                </div>
                <Icons.GitBranch size={21} />
              </div>
              <div className="flow-overview">
                {[
                  ["leads", "All Leads", Icons.Building2],
                  ["potential", "Potential", Icons.Kanban],
                  ["documents", "Documents", Icons.Files],
                  ["deals", "Sales Deals", Icons.BadgeCheck],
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
                <h2>Storage</h2>
                <Icons.Cloud size={21} />
              </div>
              <div className="storage-detail">
                <span className="cloud-mark">
                  <Icons.Cloud size={30} />
                </span>
                <div>
                  <strong>Google Drive</strong>
                  <Badge tone={summary.drive.connected ? "success" : "warning"}>
                    {summary.drive.connected ? "Connected" : "Not connected"}
                  </Badge>
                </div>
              </div>
              {canAdmin(user!.role) && (
                <Link className="text-link" to="/admin/configuration">
                  Manage integration <Icons.ArrowUpRight size={14} />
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
    <Modal title="Search" onClose={close}>
      <div className="global-search">
        <div className="search-field">
          <Icons.Search size={20} />
          <Input
            aria-label="Global search"
            autoFocus
            placeholder="Company, project, or code…"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </div>
        {q.length < 2 ? (
          <p className="muted">Enter at least 2 characters.</p>
        ) : result.isPending ? (
          <Skeleton rows={3} />
        ) : result.error ? (
          <ErrorPanel error={result.error} />
        ) : !result.data.items.length ? (
          <EmptyState
            title="No results"
            description="Try a different company name or record code."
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
      toast("Password updated. Please sign in again.");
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
          <span className="eyebrow">PROFILE</span>
          <h1>Account Security</h1>
        </div>
      </div>
      <section className="panel security-form">
        <h2>Change Password</h2>
        <p className="muted">Active sessions will be signed out.</p>
        <form noValidate onSubmit={save}>
          {!!error && <ErrorPanel error={error} />}
          <label>
            Current Password
            <Input
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </label>
          <label>
            New Password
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
          <Button busy={busy}>Save Password</Button>
        </form>
        {canAdmin(user!.role) && (
          <div className="security-mfa">
            <h3>Two-Factor Authentication</h3>
            <p>
              {user!.mfaEnabled
                ? "Authenticator enabled."
                : "Required for Admin Console access."}
            </p>
            <Link className="button secondary" to="/mfa">
              {user!.mfaEnabled ? "Re-verify MFA" : "Set up MFA"}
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
        title="Page not found"
        description="The requested page does not exist."
        action={
          <Link className="button" to="/">
            Back to Dashboard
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
                      aria-label="Loading page"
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
                      <Route path="analytics" element={<AnalyticsPage />} />
                      <Route path="reports" element={<ReportsPage />} />
                      <Route path="routing" element={<LeadRoutingPage />} />
                      <Route path="files" element={<ParaFilesPage />} />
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
