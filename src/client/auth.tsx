import { Input, Select } from "./controls";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  type ReactNode,
} from "react";
import {
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { Navigate, useLocation, useNavigate, Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowLeft,
  Eye,
  EyeOff,
  ShieldCheck,
  LockKeyhole,
  Mail,
  Check,
  Copy,
  X,
  KeyRound,
  CalendarOff,
  UserX,
  Clock,
  ShieldAlert,
  AlertCircle,
  WifiOff,
  CheckCircle2,
} from "lucide-react";
import { api, post, setCsrf, ApiError, finishMfaPrompt } from "./api";
import { Button, FormError, ErrorPanel, Modal, useToast } from "./ui";
import type { User } from "../shared/modules";
import { canAdmin } from "../shared/permissions";
type CRMUser = User & { username: string };
const AuthContext = createContext<{
  user: CRMUser | null;
  loading: boolean;
  reload: () => Promise<unknown>;
}>({ user: null, loading: true, reload: async () => {} });
export function clearSession(client: QueryClient) {
  setCsrf("");
  void client.cancelQueries({ predicate: (q) => q.queryKey[0] !== "session" });
  client.removeQueries({ predicate: (q) => q.queryKey[0] !== "session" });
  // Keep the observed session query so its subscribers receive the null value.
  client.setQueryData(["session"], null);
}
export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const session = useQuery({
    queryKey: ["session"],
    queryFn: async () => {
      try {
        const data = await api("/api/auth/me");
        setCsrf(data.csrfToken);
        return data.user as CRMUser;
      } catch (e) {
        if ((e as ApiError).status === 401) {
          setCsrf("");
          return null;
        }
        throw e;
      }
    },
    retry: false,
    staleTime: 60_000,
  });
  const [mfaPrompt, setMfaPrompt] = useState<{
    open: boolean;
    message?: string;
  }>({ open: false });
  useEffect(() => {
    function expired() {
      clearSession(client);
    }
    function onMfaReauth(e: Event) {
      const detail = (e as CustomEvent<{ message?: string }>).detail;
      setMfaPrompt({ open: true, message: detail?.message });
    }
    window.addEventListener("crm-session-expired", expired);
    window.addEventListener("crm-mfa-reauth", onMfaReauth);
    return () => {
      window.removeEventListener("crm-session-expired", expired);
      window.removeEventListener("crm-mfa-reauth", onMfaReauth);
    };
  }, [client]);
  return (
    <AuthContext.Provider
      value={{
        user: session.data || null,
        loading: session.isPending,
        reload: () => session.refetch(),
      }}
    >
      {session.error ? (
        <div className="center-screen">
          <ErrorPanel error={session.error} retry={() => session.refetch()} />
        </div>
      ) : (
        <>
          {children}
          {mfaPrompt.open && session.data && (
            <MfaReauthModal
              user={session.data}
              message={mfaPrompt.message}
              onVerified={async () => {
                await session.refetch();
                setMfaPrompt({ open: false });
                finishMfaPrompt(true);
                void client.invalidateQueries();
              }}
              onCancel={() => {
                setMfaPrompt({ open: false });
                finishMfaPrompt(false);
              }}
            />
          )}
        </>
      )}
    </AuthContext.Provider>
  );
}
function MfaReauthModal({
  user,
  message,
  onVerified,
  onCancel,
}: {
  user: CRMUser;
  message?: string;
  onVerified: () => Promise<void>;
  onCancel: () => void;
}) {
  const toast = useToast();
  const [setup, setSetup] = useState<{ qr: string; secret: string } | null>(
      null,
    ),
    [code, setCode] = useState(""),
    [codes, setCodes] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();

  async function startSetup() {
    setBusy(true);
    setError(undefined);
    try {
      setSetup(await post("/api/auth/mfa/setup"));
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    setError(undefined);
    try {
      const r = await post("/api/auth/mfa/verify", { code: code.trim() });
      toast("MFA verified.");
      if (r.recoveryCodes?.length) {
        setCodes(r.recoveryCodes);
      } else {
        await onVerified();
      }
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      className="mfa-reauth-modal"
      overlayClassName="mfa-reauth-overlay"
      title={
        codes.length
          ? "Save Recovery Codes"
          : user.mfaEnabled
            ? "Verify MFA"
            : "Set Up Authenticator"
      }
      description={
        codes.length
          ? "Store these one-time recovery codes securely."
          : message || "Enter the 6-digit code from your authenticator app."
      }
      onClose={() => {
        if (busy) return;
        if (codes.length) void onVerified();
        else onCancel();
      }}
    >
      <div
        className="action-form"
        style={{ display: "flex", flexDirection: "column", gap: 14 }}
      >
        <FormError error={error} />
        {codes.length ? (
          <>
            <div className="recovery-codes">
              {codes.map((c) => (
                <code key={c}>{c}</code>
              ))}
            </div>
            <div className="dialog-footer">
              <Button
                type="button"
                variant="secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(codes.join("\n"));
                    toast("Recovery codes copied.");
                  } catch {
                    toast("Copy recovery codes manually.", true);
                  }
                }}
              >
                <Copy size={15} /> Copy codes
              </Button>
              <Button type="button" onClick={() => void onVerified()}>
                Continue <ArrowRight size={15} />
              </Button>
            </div>
          </>
        ) : (
          <>
            {!user.mfaEnabled && !setup && (
              <Button type="button" onClick={startSetup} busy={busy}>
                <ShieldCheck size={16} /> Show QR Code
              </Button>
            )}
            {setup && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <img
                  className="qr-code"
                  src={setup.qr}
                  alt="Authenticator setup QR code"
                />
                <details style={{ width: "100%" }}>
                  <summary>Enter setup key manually</summary>
                  <code className="secret-display">{setup.secret}</code>
                </details>
              </div>
            )}
            {(setup || user.mfaEnabled) && (
              <form
                noValidate
                onSubmit={verify}
                style={{ display: "flex", flexDirection: "column", gap: 14 }}
              >
                <label
                  htmlFor="mfa-popup-code"
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                    margin: 0,
                  }}
                >
                  Authenticator or Recovery Code
                  <Input
                    id="mfa-popup-code"
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    placeholder="123456"
                    required
                    autoFocus
                    value={code}
                    onChange={(e) => setCode(e.target.value.trim())}
                  />
                </label>
                <div className="dialog-footer">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={onCancel}
                  >
                    Cancel
                  </Button>
                  <Button busy={busy}>
                    Verify <ArrowRight size={15} />
                  </Button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
export const useAuth = () => useContext(AuthContext);
export function Protected({
  children,
  admin = false,
}: {
  children: ReactNode;
  admin?: boolean;
}) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading)
    return (
      <div className="center-screen">
        <Brand />
        <p>Loading…</p>
      </div>
    );
  if (!user)
    return (
      <Navigate
        to={admin ? "/admin/login" : "/login"}
        replace
        state={{ from: location.pathname }}
      />
    );
  if (admin && !canAdmin(user.role))
    return (
      <div className="page">
        <ErrorPanel
          error={
            new ApiError(
              "ADMIN_FORBIDDEN",
              "Your role does not have Admin Console access.",
              403,
            )
          }
        />
      </div>
    );
  if (admin && !user.elevated)
    return <Navigate to="/mfa" replace state={{ from: location.pathname }} />;
  return children;
}
export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="brand">
      <span className="brand-symbol">
        <img
          src="/assets/relatree-app-icon.png"
          alt="RelaTree"
          className="brand-symbol-img"
        />
      </span>
      {!compact && (
        <span>
          RelaTree<span className="brand-dot">.</span>
          <small>LINDUNGIHUTAN</small>
        </span>
      )}
    </div>
  );
}
type LoginNotice = {
  tone: "error" | "warning" | "success";
  title: string;
  message: string;
  code?: string;
  action?: {
    label: string;
    href?: string;
    to?: string;
  };
};
const ADMIN_CONTACT_HREF =
  "https://wa.me/6287737469104?text=Halo%20Admin%20RelaTree%20CRM%2C%20saya%20butuh%20bantuan%20akses.";
function mapLoginError(err: unknown): LoginNotice {
  const apiErr = err as Partial<ApiError> & { code?: string; message?: string; status?: number };
  const code = String(apiErr?.code || "");
  const message = String(apiErr?.message || "");
  switch (code) {
    case "LOGIN_FAILED":
      return {
        tone: "error",
        code,
        title: "Username atau Password Salah",
        message:
          message ||
          "Periksa kembali username/email dan password kamu, lalu coba lagi.",
        action: { label: "Lupa Password?", to: "/forgot-password" },
      };
    case "INTERN_EXPIRED":
      return {
        tone: "warning",
        code,
        title: "Masa Magang Berakhir",
        message:
          message ||
          "Masa magang akun kamu telah berakhir. Hubungi Admin LindungiHutan untuk perpanjangan akses.",
        action: { label: "Hubungi Admin", href: ADMIN_CONTACT_HREF },
      };
    case "ACCESS_EXPIRED":
      return {
        tone: "warning",
        code,
        title: "Masa Aktif Akun Berakhir",
        message:
          message ||
          "Masa aktif akun kamu telah berakhir. Hubungi Admin LindungiHutan untuk memperpanjang akses.",
        action: { label: "Hubungi Admin", href: ADMIN_CONTACT_HREF },
      };
    case "ACCOUNT_INACTIVE":
      return {
        tone: "warning",
        code,
        title: "Akun Tidak Aktif",
        message:
          message ||
          "Akun kamu sedang dinonaktifkan. Hubungi Admin LindungiHutan untuk mengaktifkan kembali.",
        action: { label: "Hubungi Admin", href: ADMIN_CONTACT_HREF },
      };
    case "MENTOR_INACTIVE":
      return {
        tone: "warning",
        code,
        title: "Mentor Tidak Aktif",
        message:
          message ||
          "Akses akun magang memerlukan mentor yang aktif. Hubungi Admin LindungiHutan.",
        action: { label: "Hubungi Admin", href: ADMIN_CONTACT_HREF },
      };
    case "LOGIN_COOLDOWN":
      return {
        tone: "error",
        code,
        title: "Terlalu Banyak Percobaan",
        message:
          message ||
          "Demi keamanan, login sementara dibatasi. Silakan coba lagi dalam 15 menit.",
        action: { label: "Reset Password", to: "/forgot-password" },
      };
    case "PORTAL_MISMATCH":
      return {
        tone: "warning",
        code,
        title: "Portal Tidak Sesuai",
        message:
          message ||
          "Akun ini bukan akun magang (Intern). Silakan masuk melalui tab Workspace.",
        action: { label: "Buka Workspace", to: "/login" },
      };
    case "ADMIN_FORBIDDEN":
      return {
        tone: "warning",
        code,
        title: "Akses Admin Ditolak",
        message:
          message ||
          "Role kamu tidak memiliki akses ke Admin Console. Silakan masuk melalui tab Workspace.",
        action: { label: "Buka Workspace", to: "/login" },
      };
    case "MAINTENANCE":
      return {
        tone: "warning",
        code,
        title: "Sedang Pemeliharaan",
        message:
          message || "Workspace sedang dalam pemeliharaan. Coba lagi nanti.",
      };
    case "DATABASE_UNAVAILABLE":
      return {
        tone: "error",
        code,
        title: "Koneksi Database Terputus",
        message:
          message ||
          "Database belum dapat dihubungi saat ini. Hubungi Admin LindungiHutan.",
        action: { label: "Hubungi Admin", href: ADMIN_CONTACT_HREF },
      };
    default:
      if (apiErr?.status && apiErr.status >= 500) {
        return {
          tone: "error",
          code: code || "INTERNAL_ERROR",
          title: "Server Bermasalah",
          message:
            message ||
            "Layanan belum dapat memproses permintaan. Coba beberapa saat lagi.",
        };
      }
      return {
        tone: "error",
        code: code || "NETWORK_ERROR",
        title: "Gagal Masuk",
        message:
          message ||
          "Tidak dapat terhubung ke server. Periksa koneksi internet kamu dan coba lagi.",
      };
  }
}
function LoginNoticeIcon({ notice }: { notice: LoginNotice }) {
  if (notice.tone === "success") return <CheckCircle2 size={24} />;
  switch (notice.code) {
    case "LOGIN_FAILED":
      return <KeyRound size={24} />;
    case "INTERN_EXPIRED":
    case "ACCESS_EXPIRED":
      return <CalendarOff size={24} />;
    case "ACCOUNT_INACTIVE":
    case "MENTOR_INACTIVE":
      return <UserX size={24} />;
    case "LOGIN_COOLDOWN":
      return <Clock size={24} />;
    case "PORTAL_MISMATCH":
    case "ADMIN_FORBIDDEN":
      return <ShieldAlert size={24} />;
    case "DATABASE_UNAVAILABLE":
    case "INTERNAL_ERROR":
    case "NETWORK_ERROR":
      return <WifiOff size={24} />;
    default:
      return <AlertCircle size={24} />;
  }
}
function LoginNoticePopup({
  notice,
  onClose,
}: {
  notice: LoginNotice;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className="rt-notice-backdrop"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="rt-notice-title"
      onClick={onClose}
    >
      <div
        className={`rt-notice-card is-${notice.tone}`}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="rt-notice-close"
          aria-label="Tutup notifikasi"
          onClick={onClose}
        >
          <X size={16} />
        </button>
        <div className="rt-notice-icon">
          <LoginNoticeIcon notice={notice} />
        </div>
        <h2 id="rt-notice-title">{notice.title}</h2>
        <p>{notice.message}</p>
        <div className="rt-notice-actions">
          {notice.action?.to && (
            <Link
              to={notice.action.to}
              className="rt-notice-btn is-ghost"
              onClick={onClose}
            >
              {notice.action.label}
            </Link>
          )}
          {notice.action?.href && (
            <a
              href={notice.action.href}
              target="_blank"
              rel="noopener noreferrer"
              className="rt-notice-btn is-ghost"
            >
              {notice.action.label}
            </a>
          )}
          <button
            type="button"
            className="rt-notice-btn is-primary"
            onClick={onClose}
          >
            {notice.tone === "success" ? "Lanjutkan" : "Mengerti"}
          </button>
        </div>
      </div>
    </div>
  );
}
export function LoginPage({
  admin = false,
  intern = false,
}: {
  admin?: boolean;
  intern?: boolean;
}) {
  const [identifier, setIdentifier] = useState(""),
    [password, setPassword] = useState(""),
    [visible, setVisible] = useState(false),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState<LoginNotice | null>(null);
  const { user, reload } = useAuth(),
    navigate = useNavigate();
  const config = useQuery({
    queryKey: ["public"],
    queryFn: () => api("/api/public"),
    staleTime: 60_000,
    retry: false,
  });
  if (user && (!admin || user.elevated))
    return <Navigate to={admin ? "/admin/overview" : "/"} replace />;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (config.data?.databaseReady === false) {
      setNotice({
        tone: "error",
        code: "DATABASE_UNAVAILABLE",
        title: "Koneksi Database Terputus",
        message:
          "Sistem belum dapat memproses login karena database tidak tersedia. Hubungi Admin LindungiHutan.",
        action: { label: "Hubungi Admin", href: ADMIN_CONTACT_HREF },
      });
      return;
    }
    if (!identifier.trim() || !password) {
      setNotice({
        tone: "warning",
        code: "VALIDATION",
        title: "Data Belum Lengkap",
        message: "Silakan isi Username/Email dan Password terlebih dahulu.",
      });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const data = await post("/api/auth/login", {
        identifier,
        password,
        portal: admin ? "admin" : intern ? "intern" : "user",
      });
      setCsrf(data.csrfToken);
      setPassword("");
      setNotice({
        tone: "success",
        title: "Login Berhasil",
        message: admin
          ? "Verifikasi berhasil. Mengalihkan ke autentikasi MFA…"
          : "Selamat datang kembali di RelaTree CRM.",
      });
      await new Promise((r) => setTimeout(r, 450));
      await reload();
      navigate(admin ? "/mfa" : "/", { replace: true });
    } catch (err) {
      setNotice(mapLoginError(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="rt-login-shell">
      <aside className="rt-login-aside">
        <div className="rt-login-brand">
          <img src="/assets/White-logo-CRM.png" alt="RelaTree" />
          <div className="rt-login-brand-copy">
            <strong>RelaTree</strong>
            <small>CRM PLATFORM BY LINDUNGIHUTAN</small>
          </div>
        </div>
        <div className="rt-login-hero">
          <h1>
            Hubungan Erat,
            <br />
            Dampak Hebat.
          </h1>
          <p>
            Kelola relasi Mitra Hijau, pantau dampak penanaman, dan jalin
            kolaborasi berkelanjutan dalam satu ruang kerja.
          </p>
        </div>
      </aside>
      <main className="rt-login-main">
        <header className="rt-login-top">
          <div className="rt-login-pill">
            <img src="/assets/relatree-mark.png" alt="" />
            <span>RelaTree CRM</span>
          </div>
          <nav className="rt-login-portals" aria-label="Portal">
            <Link
              to="/login"
              className={!admin && !intern ? "is-active" : undefined}
            >
              Workspace
            </Link>
            <Link to="/intern/login" className={intern ? "is-active" : undefined}>
              Intern
            </Link>
          </nav>
        </header>

        <section className="rt-login-center" aria-label="Sign in">
          <div className="rt-login-box">
            <div className="rt-login-head">
              <h1>
                {admin
                  ? "Admin Console"
                  : intern
                    ? "Intern Portal"
                    : "Selamat Datang"}
              </h1>
              <p>
                {admin
                  ? "Lead, Analyst, and Manager roles. MFA required."
                  : intern
                    ? "Scoped access to assigned records until internship end date."
                    : "Masuk ke akun CRM RelaTree LindungiHutan"}
              </p>
            </div>

            {config.data?.databaseReady === false && (
              <div className="callout warning">
                Database connection unavailable. Contact an administrator.
              </div>
            )}

            <form noValidate onSubmit={submit} className="rt-login-form">
              <div className="rt-field">
                <label htmlFor="identifier">Username or Email</label>
                <div className="rt-input-icon">
                  <Mail size={16} aria-hidden="true" />
                  <Input
                    id="identifier"
                    autoComplete="username"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Username or email"
                  />
                </div>
              </div>
              <div className="rt-field">
                <div className="rt-field-row">
                  <label htmlFor="password">Password</label>
                  <Link className="forgot-link" to="/forgot-password">
                    Forgot password?
                  </Link>
                </div>
                <div className="password-input">
                  <Input
                    id="password"
                    autoComplete="current-password"
                    type={visible ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                  />
                  <button
                    type="button"
                    aria-label={visible ? "Hide password" : "Show password"}
                    onClick={() => setVisible(!visible)}
                  >
                    {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
              <Button type="submit" busy={busy} className="rt-submit-btn">
                <span>Sign in {admin ? "to Admin" : ""}</span>
                <ArrowRight size={17} />
              </Button>
            </form>
          </div>
        </section>

        <footer className="rt-login-foot">
          <p>
            Butuh bantuan akses?{" "}
            <a
              href={ADMIN_CONTACT_HREF}
              target="_blank"
              rel="noopener noreferrer"
            >
              Hubungi Admin LindungiHutan
            </a>
          </p>
          <small>© 2026 RelaTree CRM • LindungiHutan</small>
        </footer>
      </main>
      {notice && (
        <LoginNoticePopup notice={notice} onClose={() => setNotice(null)} />
      )}
    </div>
  );
}
export function ActivationPage() {
  const token = new URLSearchParams(useLocation().search).get("token"),
    navigate = useNavigate();
  const [p, setP] = useState(""),
    [confirm, setConfirm] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const toast = useToast();
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (p !== confirm) {
      setError(new Error("Passwords do not match."));
      return;
    }
    setBusy(true);
    try {
      await post("/api/auth/activate", { token, password: p });
      toast("Password saved. Please sign in.");
      navigate("/login", { replace: true });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="center-screen auth-small">
      <Brand />
      <div className="panel">
        <h1>Set Password</h1>
        <p>Minimum 12 characters. Single-use link.</p>
        <form noValidate onSubmit={save}>
          <FormError error={error} />
          <label htmlFor="new-password">New Password</label>
          <Input
            id="new-password"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
            value={p}
            onChange={(e) => setP(e.target.value)}
          />
          <label htmlFor="confirm-password">Confirm Password</label>
          <Input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
          <Button busy={busy}>
            Save Password <Check size={16} />
          </Button>
        </form>
      </div>
      <Link to="/login">Back to sign in</Link>
    </div>
  );
}
export function ForgotPassword() {
  return (
    <div className="center-screen auth-small">
      <Brand />
      <div className="panel">
        <LockKeyhole size={28} />
        <h1>Reset Password</h1>
        <p>
          Contact a Lead, Analyst, or Manager to issue a one-time reset link
          from Users & Teams.
        </p>
        <Link className="button" to="/login">
          <ArrowLeft size={16} /> Back to sign in
        </Link>
      </div>
    </div>
  );
}
export function MfaPage() {
  const { user, reload } = useAuth();
  const [setup, setSetup] = useState<{ qr: string; secret: string } | null>(
      null,
    ),
    [code, setCode] = useState(""),
    [codes, setCodes] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const navigate = useNavigate(),
    toast = useToast();
  if (user && !canAdmin(user.role)) return <Navigate to="/" replace />;
  async function start() {
    setBusy(true);
    try {
      setSetup(await post("/api/auth/mfa/setup"));
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const r = await post("/api/auth/mfa/verify", { code });
      await reload();
      if (r.recoveryCodes?.length) setCodes(r.recoveryCodes);
      else navigate("/admin/overview", { replace: true });
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="center-screen auth-small">
      <Brand />
      <div className="panel mfa-panel">
        <div className="login-icon">
          <ShieldCheck size={26} />
        </div>
        <h1>
          {codes.length
            ? "Save Recovery Codes"
            : user?.mfaEnabled
              ? "Two-Factor Verification"
              : "Set Up Authenticator"}
        </h1>
        <FormError error={error} />
        {codes.length ? (
          <>
            <p>Each recovery code can only be used once.</p>
            <div className="recovery-codes">
              {codes.map((c) => (
                <code key={c}>{c}</code>
              ))}
            </div>
            <Button
              variant="secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(codes.join("\n"));
                  toast("Recovery codes copied.");
                } catch {
                  toast("Copy recovery codes manually.", true);
                }
              }}
            >
              <Copy size={16} /> Copy codes
            </Button>
            <Button
              onClick={() => navigate("/admin/overview", { replace: true })}
            >
              Continue <ArrowRight size={16} />
            </Button>
          </>
        ) : (
          <>
            <p>
              {user?.mfaEnabled
                ? "Enter your authenticator or recovery code."
                : "Enable MFA to access Admin Console."}
            </p>
            {!user?.mfaEnabled && !setup && (
              <Button onClick={start} busy={busy}>
                Set up authenticator
              </Button>
            )}
            {setup && (
              <>
                <img
                  className="qr-code"
                  src={setup.qr}
                  alt="Authenticator setup QR code"
                />
                <details>
                  <summary>Enter setup key manually</summary>
                  <code className="secret-display">{setup.secret}</code>
                </details>
              </>
            )}
            {(setup || user?.mfaEnabled) && (
              <form noValidate onSubmit={verify}>
                <label htmlFor="mfa-code">Authenticator / Recovery Code</label>
                <Input
                  id="mfa-code"
                  autoComplete="one-time-code"
                  required
                  autoFocus
                  value={code}
                  onChange={(e) => setCode(e.target.value.trim())}
                />
                <Button busy={busy}>
                  Verify <ArrowRight size={16} />
                </Button>
              </form>
            )}
          </>
        )}
      </div>
      <Link to="/">Back to workspace</Link>
    </div>
  );
}
