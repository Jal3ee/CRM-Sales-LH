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
  Leaf,
  LockKeyhole,
  Check,
  Copy,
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
      toast("Verifikasi MFA berhasil.");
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
          ? "Simpan Recovery Codes"
          : user.mfaEnabled
            ? "Verifikasi Ulang MFA"
            : "Aktifkan Authenticator MFA"
      }
      description={
        codes.length
          ? "Simpan kode darurat berikut di tempat aman sebelum melanjutkan."
          : message ||
            "Sesi keamanan MFA telah kedaluwarsa. Masukkan kode 6 digit dari aplikasi Authenticator untuk langsung melanjutkan."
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
                    toast("Recovery codes disalin.");
                  } catch {
                    toast("Salin recovery codes secara manual.", true);
                  }
                }}
              >
                <Copy size={15} /> Salin kode
              </Button>
              <Button type="button" onClick={() => void onVerified()}>
                Selesai & Lanjutkan <ArrowRight size={15} />
              </Button>
            </div>
          </>
        ) : (
          <>
            {!user.mfaEnabled && !setup && (
              <Button type="button" onClick={startSetup} busy={busy}>
                <ShieldCheck size={16} /> Tampilkan QR Authenticator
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
                  alt="QR setup authenticator CRM Sales LH"
                />
                <details style={{ width: "100%" }}>
                  <summary>Masukkan kunci secara manual</summary>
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
                  Kode Authenticator (6 digit) atau Recovery Code
                  <Input
                    id="mfa-popup-code"
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    placeholder="Contoh: 123456"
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
                    Batal
                  </Button>
                  <Button busy={busy}>
                    Verifikasi & Lanjutkan <ArrowRight size={15} />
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
        <p>Membuka workspace…</p>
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
              "Role kamu tidak memiliki akses Admin Console.",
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
        <Leaf size={21} strokeWidth={1.7} />
      </span>
      {!compact && (
        <span>
          Sales<span className="brand-dot">.</span>
          <small>LINDUNGIHUTAN</small>
        </span>
      )}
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
    [error, setError] = useState<unknown>();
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
    setBusy(true);
    setError(undefined);
    try {
      const data = await post("/api/auth/login", {
        identifier,
        password,
        portal: admin ? "admin" : intern ? "intern" : "user",
      });
      setCsrf(data.csrfToken);
      setPassword("");
      await reload();
      navigate(admin ? "/mfa" : "/", { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login-shell">
      <aside className="login-story">
        <Brand />
        <div className="login-story-body">
          <span className="eyebrow">RUANG KERJA SALES</span>
          <h1>
            Hubungan yang baik.
            <br />
            Kolaborasi yang berarti.
          </h1>
          <p>
            Jaga setiap percakapan, rencanakan langkah berikutnya, dan bawa
            peluang menjadi dampak.
          </p>
          <div className="login-flow">
            <span>
              <i />
              All Leads
            </span>
            <ArrowRight size={16} />
            <span>
              <i />
              Potential
            </span>
            <ArrowRight size={16} />
            <span>
              <i />
              Deal
            </span>
          </div>
        </div>
        <div className="login-foot">
          <span className="dot" /> Satu alur. Seluruh tim.
        </div>
      </aside>
      <main className="login-main">
        <div className="login-form">
          <div className="login-icon">
            {admin ? <ShieldCheck size={26} /> : <LockKeyhole size={26} />}
          </div>
          <span className="eyebrow">
            {admin ? "ADMIN CONSOLE" : "SELAMAT DATANG"}
          </span>
          <h2>
            {admin
              ? "Masuk ke Admin Console"
              : intern
                ? "Masuk sebagai magang"
                : "Masuk ke workspace"}
          </h2>
          {intern && (
            <p className="login-subtitle">
              Gunakan akun yang diberikan pembimbing. Akses berakhir otomatis
              sesuai masa magang.
            </p>
          )}
          <p>
            {admin
              ? "Untuk Lead, Analyst, dan Manager. Verifikasi dua langkah diperlukan."
              : "Gunakan akun tim untuk melanjutkan pekerjaanmu."}
          </p>
          {config.data?.databaseReady === false && (
            <div className="callout warning">
              Koneksi database belum tersedia. Hubungi pengelola workspace.
            </div>
          )}
          <form noValidate onSubmit={submit}>
            <FormError error={error} />
            <label htmlFor="identifier">Username atau email</label>
            <Input
              id="identifier"
              autoComplete="username"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="Username akun tim"
            />
            <label htmlFor="password">Password</label>
            <div className="password-input">
              <Input
                id="password"
                autoComplete="current-password"
                type={visible ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                aria-label={
                  visible ? "Sembunyikan password" : "Tampilkan password"
                }
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            <Link className="forgot-link" to="/forgot-password">
              Lupa password?
            </Link>
            <Button type="submit" busy={busy}>
              Masuk {admin ? "sebagai admin" : ""}
              <ArrowRight size={17} />
            </Button>
          </form>
          <div className="login-other">
            <Link to={admin ? "/login" : "/admin/login"}>
              {admin ? "Kembali ke login user" : "Masuk ke Admin Console"}{" "}
              <ArrowUp />
            </Link>
            {!admin && (
              <Link to={intern ? "/login" : "/intern/login"}>
                {intern ? "Login anggota tetap" : "Login magang"}{" "}
                <ArrowRight size={13} />
              </Link>
            )}
          </div>
          <p className="login-security">
            <ShieldCheck size={14} /> Akses sesuai peran. Aktivitas tercatat.
          </p>
        </div>
        <small className="login-copyright">
          CRM Sales LH · Workspace internal
        </small>
      </main>
    </div>
  );
}
function ArrowUp() {
  return <ArrowRight size={14} />;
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
      setError(new Error("Konfirmasi password belum cocok."));
      return;
    }
    setBusy(true);
    try {
      await post("/api/auth/activate", { token, password: p });
      toast("Password berhasil disimpan. Silakan masuk.");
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
        <h1>Siapkan password akunmu</h1>
        <p>Gunakan minimal 12 karakter. Tautan hanya dapat dipakai sekali.</p>
        <form noValidate onSubmit={save}>
          <FormError error={error} />
          <label htmlFor="new-password">Password baru</label>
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
          <label htmlFor="confirm-password">Konfirmasi password</label>
          <Input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
          <Button busy={busy}>
            Aktifkan password <Check size={16} />
          </Button>
        </form>
      </div>
      <Link to="/login">Kembali ke login</Link>
    </div>
  );
}
export function ForgotPassword() {
  return (
    <div className="center-screen auth-small">
      <Brand />
      <div className="panel">
        <LockKeyhole size={28} />
        <h1>Butuh reset password?</h1>
        <p>
          Hubungi Lead, Analyst, atau Manager workspace. Mereka dapat
          menerbitkan tautan reset sekali pakai dari Users & Teams.
        </p>
        <p className="muted">
          Pengiriman email otomatis belum dikonfigurasi. Jangan membagikan
          password atau kode authenticator.
        </p>
        <Link className="button" to="/login">
          <ArrowLeft size={16} /> Kembali ke login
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
            ? "Simpan recovery codes"
            : user?.mfaEnabled
              ? "Verifikasi dua langkah"
              : "Siapkan authenticator"}
        </h1>
        <FormError error={error} />
        {codes.length ? (
          <>
            <p>
              Simpan kode ini di tempat aman. Setiap kode hanya dapat digunakan
              sekali dan tidak akan ditampilkan lagi.
            </p>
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
                  toast("Recovery codes disalin.");
                } catch {
                  toast(
                    "Tidak dapat menyalin. Salin recovery codes secara manual.",
                    true,
                  );
                }
              }}
            >
              <Copy size={16} /> Salin kode
            </Button>
            <Button
              onClick={() => navigate("/admin/overview", { replace: true })}
            >
              Sudah disimpan <ArrowRight size={16} />
            </Button>
          </>
        ) : (
          <>
            <p>
              {user?.mfaEnabled
                ? "Masukkan kode dari aplikasi authenticator, atau gunakan recovery code."
                : "Aktifkan verifikasi dua langkah untuk mengakses Pengaturan dan Admin Console."}
            </p>
            {!user?.mfaEnabled && !setup && (
              <Button onClick={start} busy={busy}>
                Siapkan authenticator
              </Button>
            )}
            {setup && (
              <>
                <img
                  className="qr-code"
                  src={setup.qr}
                  alt="QR setup authenticator CRM Sales LH"
                />
                <details>
                  <summary>Masukkan kunci secara manual</summary>
                  <code className="secret-display">{setup.secret}</code>
                </details>
              </>
            )}
            {(setup || user?.mfaEnabled) && (
              <form noValidate onSubmit={verify}>
                <label htmlFor="mfa-code">Kode authenticator / recovery</label>
                <Input
                  id="mfa-code"
                  autoComplete="one-time-code"
                  required
                  autoFocus
                  value={code}
                  onChange={(e) => setCode(e.target.value.trim())}
                />
                <Button busy={busy}>
                  Verifikasi <ArrowRight size={16} />
                </Button>
              </form>
            )}
          </>
        )}
      </div>
      <Link to="/">Kembali ke workspace</Link>
    </div>
  );
}
