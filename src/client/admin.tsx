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
  const q = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: () => api("/api/v1/admin/overview"),
  });
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">ADMIN CONSOLE</span>
          <h1>Workspace, terkendali.</h1>
          <p>Kelola akses, pengaturan, dan aktivitas dari satu tempat.</p>
        </div>
        <Badge tone="success">
          <ShieldCheck size={13} /> Verifikasi dua langkah aktif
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
              label="Akun aktif"
              note="Di workspace"
            />
            <Stat
              icon={Activity}
              value={q.data.actions}
              label="Aktivitas tercatat"
              note="24 jam terakhir"
            />
            <Stat
              icon={AlertTriangle}
              value={q.data.errors}
              label="Gagal / ditolak"
              note="24 jam terakhir"
            />
            <Stat
              icon={HardDrive}
              value={q.data.files}
              label="Berkas Google Drive"
              note="Metadata terhubung"
            />
          </div>
          <div className="admin-shortcuts">
            {[
              [
                "/admin/users",
                "Users & Teams",
                "Akun, role, dan akses workspace.",
                Users,
              ],
              [
                "/admin/configuration",
                "Configuration",
                "Pengaturan seluruh modul dan integrasi.",
                Settings2,
              ],
              [
                "/admin/logs",
                "Activity Logs",
                "Telusuri aksi, perubahan, dan hasil proses.",
                History,
              ],
              [
                "/admin/usage",
                "Durasi Aktif & QoL",
                "Waktu pemakaian nyata (bukan idle), histori harian, dan blueprint otomatisasi.",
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
        </>
      )}
    </div>
  );
}
function formatActiveDuration(seconds: number) {
  const s = Math.max(0, Math.round(seconds || 0));
  if (s === 0) return "0 mnt";
  if (s < 60) return `${s} dtk`;
  const m = Math.floor(s / 60);
  const remS = s % 60;
  if (m < 60) return remS > 0 ? `${m} mnt ${remS} dtk` : `${m} mnt`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  return remM > 0 ? `${h} jam ${remM} mnt` : `${h} jam`;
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
          <span className="eyebrow">
            TELEMETRI PEMAKAIAN AKTUAL & OTOMATISASI
          </span>
          <h1>Durasi Pemakaian CRM & Blueprint QoL</h1>
          <p>
            Mengukur waktu aktif nyata setiap user saat benar-benar bergerak,
            mengetik, atau berinteraksi (bukan tab diam/idle).
          </p>
        </div>
        <Badge tone="success">
          <Clock size={13} /> Anti-Idle Tracking (Window 15 dtk)
        </Badge>
      </div>

      <div className="callout">
        <Clock size={19} />
        <div>
          <strong>Metodologi Pengukuran Waktu Aktif Nyata (Zero-Idle)</strong>
          <p>
            Sistem hanya menghitung detik ketika tab CRM terlihat aktif{" "}
            (<code>visibilityState === "visible"</code>) <strong>DAN</strong>{" "}
            terdapat pergerakan nyata (gerakan kursor, klik, ketikan keyboard,
            scroll, atau sentuhan layar) dalam jendela 15 detik terakhir. Jika
            user meninggalkan layar atau diam lebih dari 15 detik, penghitung
            otomatis berhenti.
          </p>
        </div>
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
              label="Total Waktu Aktif Hari Ini"
              note={`${activeTodayUsers} user aktif bergerak hari ini`}
            />
            <Stat
              icon={Activity}
              value={formatActiveDuration(totalPeriodSeconds)}
              label={`Total Waktu Aktif (${days} Hari)`}
              note="Akumulasi pergerakan nyata tim"
            />
            <Stat
              icon={Sparkles}
              value={totalInteractions.toLocaleString("id-ID")}
              label={`Interaksi Tercatat (${days} Hari)`}
              note="Klik, ketik, navigasi, & aksi"
            />
            <Stat
              icon={Users}
              value={users.length}
              label="Total Akun Terpantau"
              note={`Zona waktu ${q.data.timezone}`}
            />
          </div>

          <section className="table-panel" style={{ marginBottom: 24 }}>
            <div className="table-toolbar">
              <div>
                <strong>Ringkasan Durasi Aktif per User</strong>
                <p className="muted small">
                  Perbandingan waktu aktif hari ini, 7 hari terakhir, dan
                  periode terpilih.
                </p>
              </div>
              <div className="table-tools">
                <Select
                  aria-label="Filter user durasi"
                  value={userFilter}
                  onChange={(e) => setUserFilter(e.target.value)}
                >
                  <option value="">Semua anggota tim</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role})
                    </option>
                  ))}
                </Select>
                <Select
                  aria-label="Periode hari"
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                >
                  <option value="7">7 hari terakhir</option>
                  <option value="14">14 hari terakhir</option>
                  <option value="30">30 hari terakhir</option>
                  <option value="60">60 hari terakhir</option>
                  <option value="90">90 hari terakhir</option>
                </Select>
              </div>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Anggota Tim</th>
                    <th>Role</th>
                    <th>Aktif Hari Ini</th>
                    <th>Interaksi Hari Ini</th>
                    <th>7 Hari Terakhir</th>
                    <th>Total ({days} Hari)</th>
                    <th>Rata-rata / Hari Aktif</th>
                    <th>Pergerakan Terakhir</th>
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
                          <Badge
                            tone={u.today_seconds > 0 ? "success" : ""}
                          >
                            {formatActiveDuration(u.today_seconds)}
                          </Badge>
                        </td>
                        <td>
                          {Number(u.today_interactions || 0).toLocaleString(
                            "id-ID",
                          )}{" "}
                          aksi
                        </td>
                        <td>{formatActiveDuration(u.week_seconds)}</td>
                        <td>
                          <strong>
                            {formatActiveDuration(u.period_seconds)}
                          </strong>
                          <small className="cell-subtext">
                            {u.active_days} hari aktif
                          </small>
                        </td>
                        <td>{formatActiveDuration(avgSec)} / hari</td>
                        <td>
                          {u.last_active_at
                            ? date(u.last_active_at, true)
                            : "Belum tercatat"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="table-panel" style={{ marginBottom: 24 }}>
            <div className="table-toolbar">
              <div>
                <strong>Log Historikal Harian per User</strong>
                <p className="muted small">
                  Catatan harian tanggal demi tanggal beserta rincian waktu
                  di setiap modul.
                </p>
              </div>
              <Badge>{history.length} baris histori harian</Badge>
            </div>
            {history.length === 0 ? (
              <EmptyState
                title="Belum ada histori pada filter ini"
                description="Begitu user bergerak atau mengetik di CRM, durasi aktif hariannya langsung tercatat otomatis setiap 15 detik."
              />
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Tanggal</th>
                      <th>User</th>
                      <th>Role</th>
                      <th>Durasi Aktif Aktual</th>
                      <th>Jumlah Interaksi</th>
                      <th>Mulai Aktif</th>
                      <th>Terakhir Aktif</th>
                      <th>Rincian Modul yang Dibuka</th>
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
                              "id-ID",
                            )}{" "}
                            interaksi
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

          <section className="panel qol-recommendations">
            <div className="section-heading">
              <div>
                <span className="eyebrow">
                  ANALISIS BUSINESS FLOW & REKOMENDASI OTOMATISASI
                </span>
                <h2>
                  Blueprint QoL: Agar Tim Sales Hanya Sebentar Mengurus Data di
                  CRM
                </h2>
                <p className="muted small">
                  Dirancang khusus dari alur bisnis LindungiHutan (Outbound /
                  All Leads → Potential → BANT & Meeting → Proposal/LoI →
                  Handover CL → Sales Deal → Admin Dokumen → Piutang).
                </p>
              </div>
              <Badge tone="success">Target: &lt; 15 menit/hari di CRM</Badge>
            </div>
            <div className="report-bento">
              <article className="workspace-item">
                <Badge tone="success">SUDAH AKTIF DI SISTEM INI</Badge>
                <h4>1. Otomatisasi Set Up Meeting (Initial Meet & Nego Meet)</h4>
                <p className="small muted">
                  Saat sales klik <strong>+ Set Initial Meet</strong> atau{" "}
                  <strong>+ Set Nego Meet</strong>, sistem langsung mengisi
                  otomatis nama PIC klien, email, judul, dan preset waktu 1 klik
                  (Hari ini / Besok). Begitu disimpan, jadwal & catatan langsung
                  tertulis di ringkasan proyek, mengupdate{" "}
                  <em>Langkah berikutnya</em>, tanggal tindak lanjut, serta
                  mereset umur Rotten saat ditandai selesai.
                </p>
              </article>
              <article className="workspace-item">
                <Badge tone="success">SUDAH AKTIF DI SISTEM INI</Badge>
                <h4>2. Zero-Typing Lead Matcher & Auto-Format WhatsApp +62</h4>
                <p className="small muted">
                  Pemilihan lead di Potential menampilkan kartu rekomendasi
                  terdekat dalam 1 klik. Nomor WhatsApp sudah memiliki prefix{" "}
                  <code>+62</code> permanen (cukup ketik angka) disertai tombol{" "}
                  <strong>Chat WA ↗</strong> (deep-link <code>wa.me</code>) dan{" "}
                  <strong>Kirim Email ↗</strong> langsung dari kartu pop-up.
                </p>
              </article>
              <article className="workspace-item">
                <Badge tone="success">SUDAH AKTIF DI SISTEM INI</Badge>
                <h4>3. Center Pop-up Card + Inline BANT Quick-Edit</h4>
                <p className="small muted">
                  Seluruh detail Potential dibuka dalam Center Pop-up Card
                  dengan latar belakang blur. Mengisi Budget, Authority, Needs,
                  dan Timeline cukup klik langsung pada kartu BANT tanpa perlu
                  membuka modal berlapis-lapis.
                </p>
              </article>
              <article className="workspace-item">
                <Badge tone="warning">REKOMENDASI TAHAP BERIKUTNYA</Badge>
                <h4>4. Auto-Stage Progression dari Aksi Operasional</h4>
                <p className="small muted">
                  Saat <strong>Initial Meeting</strong> dibuat/selesai, stage
                  otomatis naik dari <em>Pre-Meeting</em> ke{" "}
                  <em>Initial Meeting</em>. Saat lampiran{" "}
                  <strong>Proposal</strong> dikonfirmasi kirim, stage otomatis
                  berpindah ke <em>Proposal Sent</em>. Saat{" "}
                  <strong>Nego Meet</strong> dicatat, otomatis naik ke{" "}
                  <em>Negotiation</em>. Sales tidak perlu lagi drag-and-drop
                  kanban manual.
                </p>
              </article>
              <article className="workspace-item">
                <Badge tone="warning">REKOMENDASI TAHAP BERIKUTNYA</Badge>
                <h4>5. WhatsApp Template & Follow-Up 1-Klik</h4>
                <p className="small muted">
                  Tombol <strong>Chat WA ↗</strong> dilengkapi pilihan template
                  pesan otomatis berdasarkan stage (misal: template perkenalan
                  Initial Meet, konfirmasi pengiriman Proposal CorporaTree, atau
                  reminder MoU) yang otomatis menyisipkan nama PIC dan nama
                  perusahaan, sekaligus mencatat aktivitas follow-up ke
                  timeline.
                </p>
              </article>
              <article className="workspace-item">
                <Badge tone="warning">REKOMENDASI TAHAP BERIKUTNYA</Badge>
                <h4>6. Morning Focus Mode & Auto-Reminder SLA / Rotten</h4>
                <p className="small muted">
                  Begitu sales login di pagi hari, tampil 3–5 kartu prioritas{" "}
                  <em>"Harus Diselesaikan Hari Ini"</em> (peluang mendekati SLA,
                  meeting hari ini, dan proposal yang belum di-follow up &gt; 3
                  hari) dengan tombol aksi 1-klik langsung di Beranda tanpa
                  perlu membuka tabel dan filter.
                </p>
              </article>
            </div>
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
          .toLocaleLowerCase("id")
          .includes(search.toLocaleLowerCase("id")),
    )
    .sort((a: any, b: any) =>
      String(a[order] || "").localeCompare(String(b[order] || ""), "id"),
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
        throw new Error("Isi tanggal berakhir akses magang.");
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
      toast("Hak akses diperbarui. Sesi user dicabut.");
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
      toast("Tautan reset dibuat. Bagikan melalui kanal terverifikasi.");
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
          <p>Akun, peran, dan akses setiap anggota tim.</p>
        </div>
        <Button onClick={() => setCreate(true)}>
          <Plus size={16} /> Undang user
        </Button>
      </div>
      <div className="callout">
        <ShieldCheck size={19} />
        <div>
          <strong>Akses mengikuti role di server.</strong>
          <p>
            Piutang & Admin Dokumen: Lead, Admin, Analyst, Manager, Viewer
            (baca saja). Pengaturan & Console: Lead, Analyst, Manager. Role
            Viewer hanya melihat data & download Excel tanpa izin input/edit/hapus.
          </p>
        </div>
      </div>
      <section className="table-panel">
        <div className="table-toolbar">
          <Input
            aria-label="Cari anggota tim"
            placeholder="Cari nama, username, pembimbing..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setUserPage(1);
            }}
          />
          <Select
            aria-label="Filter role anggota"
            value={roleFilter}
            onChange={(e) => {
              setRoleFilter(e.target.value);
              setUserPage(1);
            }}
          >
            <option value="">Semua role</option>
            {ROLES.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </Select>
          <Select
            aria-label="Filter jenis akun"
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setUserPage(1);
            }}
          >
            <option value="">Semua akun</option>
            <option value="permanent">Permanen</option>
            <option value="intern">Magang</option>
          </Select>
          <Select
            aria-label="Urutkan anggota"
            value={order}
            onChange={(e) => {
              setOrder(e.target.value);
              setUserPage(1);
            }}
          >
            <option value="name">Nama A-Z</option>
            <option value="username">Username A-Z</option>
            <option value="role">Role A-Z</option>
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
                  <th>Anggota tim</th>
                  <th>Username</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>MFA</th>
                  <th>Tindakan</th>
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
                            Magang ·{" "}
                            {u.mentor_name || "Pembimbing belum tersedia"} ·
                            berakhir {date(u.access_expires_at, true)}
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
                            ? "Kedaluwarsa"
                            : u.active
                              ? "Aktif"
                              : "Belum aktif / nonaktif"}
                        </Badge>
                      </td>
                      <td>
                        {u.mfa_enabled ? (
                          <Badge tone="success">Aktif</Badge>
                        ) : (
                          "Belum diaktifkan"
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
                            Kelola akses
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
                      <EmptyState description="Tidak ada anggota yang cocok dengan filter." />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <div className="table-footer">
          <span>
            {visibleUsers.length} anggota / Halaman {userPage}
          </span>
          <div>
            <Button
              variant="ghost"
              disabled={userPage === 1}
              onClick={() => setUserPage(userPage - 1)}
            >
              Sebelum
            </Button>
            <Button
              variant="ghost"
              disabled={userPage * 20 >= visibleUsers.length}
              onClick={() => setUserPage(userPage + 1)}
            >
              Berikut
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
          title={`Akses ${selected.name}`}
          description="Perubahan role/status mencabut seluruh sesi user ini."
          onClose={() => setSelected(null)}
        >
          <form noValidate onSubmit={change} className="action-form">
            <FormError error={error} />
            <label>
              Nama lengkap
              <Input
                aria-label="Edit nama lengkap"
                value={selected.name}
                onChange={(e) =>
                  setSelected((v: any) => ({ ...v, name: e.target.value }))
                }
              />
            </label>
            <label>
              Username
              <Input
                aria-label="Edit username"
                value={selected.username}
                onChange={(e) =>
                  setSelected((v: any) => ({ ...v, username: e.target.value }))
                }
              />
            </label>
            <label>
              Email (opsional)
              <Input
                type="email"
                aria-label="Edit email"
                value={selected.email || ""}
                onChange={(e) =>
                  setSelected((v: any) => ({ ...v, email: e.target.value }))
                }
              />
            </label>
            {selected.account_type === "intern" && (
              <>
                <label>
                  Pembimbing
                  <Select
                    aria-label="Edit pembimbing"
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
                  Akses berakhir
                  <Input
                    aria-label="Edit masa akses"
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
              Akun aktif
            </label>
            <div className="dialog-footer">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setSelected(null)}
              >
                Batal
              </Button>
              <Button busy={busy}>Simpan akses</Button>
            </div>
          </form>
        </Modal>
      )}
      {link && (
        <Modal
          title="Tautan aktivasi / reset"
          description="Tautan sekali pakai. Bagikan hanya kepada pemilik akun melalui kanal terverifikasi."
          onClose={() => setLink("")}
        >
          <div className="action-form">
            <textarea readOnly rows={3} value={link} aria-label="Tautan akun" />
            <Button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(link);
                  toast("Tautan disalin.");
                } catch {
                  toast(
                    "Tidak dapat menyalin. Pilih dan salin tautan secara manual.",
                    true,
                  );
                }
              }}
            >
              <Copy size={16} />
              Salin tautan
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
    <Modal
      title="Undang anggota tim"
      description="User memilih password sendiri. Akun belum aktif sampai tautan dipakai."
      onClose={close}
    >
      <form noValidate onSubmit={submit} className="action-form">
        <FormError error={error} />
        <label>
          Jenis akun
          <Select
            aria-label="Jenis akun"
            value={values.accountType}
            onChange={(e) =>
              setValues((v) => ({
                ...v,
                accountType: e.target.value,
                role: e.target.value === "intern" ? "QL" : v.role,
              }))
            }
          >
            <option value="permanent">Anggota tetap</option>
            <option value="intern">Magang · akses sementara</option>
          </Select>
        </label>
        {[
          ["name", "Nama lengkap"],
          ["username", "Username"],
          ["email", "Email (opsional)"],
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
              Pembimbing / mentor
              <Select
                aria-label="Pembimbing magang"
                value={values.mentorId}
                onChange={(e) =>
                  setValues((v) => ({ ...v, mentorId: e.target.value }))
                }
              >
                <option value="">Pilih pembimbing aktif</option>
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
              Akses berakhir
              <Input
                aria-label="Akses magang berakhir"
                type="datetime-local"
                value={values.accessExpiresAt}
                onChange={(e) =>
                  setValues((v) => ({ ...v, accessExpiresAt: e.target.value }))
                }
              />
            </label>
            <p className="muted small">
              Magang hanya mengakses data operasional miliknya; tanpa keuangan,
              console, impor massal, atau handover. Sesi otomatis berakhir saat
              masa akses habis.
            </p>
          </>
        )}
        <div className="dialog-footer">
          <Button variant="secondary" type="button" onClick={close}>
            Batal
          </Button>
          <Button busy={busy}>Buat undangan</Button>
        </div>
      </form>
    </Modal>
  );
}
function RoleMatrix() {
  return (
    <section className="panel role-matrix">
      <h2>Matriks akses</h2>
      <p className="muted">
        Batas modul mengikuti aturan workspace. Viewer hanya membaca seluruh
        data & mengunduh Excel; Analyst membaca data operasional dan dapat
        mengelola konfigurasi sesuai akses console.
      </p>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Role</th>
              <th>Lihat Data & Download Excel</th>
              <th>Input / Edit / Hapus</th>
              <th>Piutang / Admin Dokumen</th>
              <th>Pengaturan / Console</th>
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
                    <span className="muted">Baca saja</span>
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
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">ADMIN CONSOLE</span>
          <h1>Configuration</h1>
          <p>Pengaturan yang konsisten untuk seluruh workspace.</p>
        </div>
        <div className="table-tools">
          <ImportButton module="configuration" />
          <Badge>
            <History size={13} /> Perubahan memiliki versi & log
          </Badge>
        </div>
      </div>
      {group === "Integrasi" && (
        <>
          <CalendarIntegration />
          <FonnteIntegration />
        </>
      )}
      {group === "Notifikasi" && <FonnteIntegration />}
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Kelompok pengaturan">
          <div className="search-field">
            <Search size={16} />
            <Input
              aria-label="Cari pengaturan"
              placeholder="Cari pengaturan…"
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
                <h2>{search ? "Hasil pencarian" : group}</h2>
                <p className="muted">
                  Tinjau dampak sebelum menyimpan. Konfigurasi lama tetap dapat
                  ditelusuri.
                </p>
              </div>
              {defs.length === 0 && (
                <EmptyState description="Tidak ada pengaturan yang cocok dengan pencarian." />
              )}
              {defs.map((d: SettingDefinition) => {
                const state = q.data.values[d.key];
                return (
                  <div className="setting-row" key={d.key}>
                    <div>
                      <h3>{d.label}</h3>
                      <p>{d.description}</p>
                      <small>
                        {d.key} · versi {state.version}
                      </small>
                    </div>
                    <div className="setting-value">
                      <span>
                        {Array.isArray(state.value)
                          ? `${state.value.length} pilihan`
                          : typeof state.value === "boolean"
                            ? state.value
                              ? "Aktif"
                              : "Nonaktif"
                            : String(state.value)}
                      </span>
                      <div className="inline-actions">
                        <Button
                          variant="ghost"
                          onClick={() => setHistory(d.key)}
                          aria-label={`Riwayat ${d.label}`}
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
                          Ubah
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
              {(group === "Operasional" ||
                search.toLowerCase().includes("backup")) && <BackupsPanel />}
              {(group === "Integrasi" ||
                search.toLowerCase().includes("drive")) && (
                <div className="integration-card">
                  <div className="integration-brand">
                    <Cloud size={28} />
                    <div>
                      <h3>Google Drive</h3>
                      <p>Dokumen, berkas, ekspor, dan arsip workspace.</p>
                    </div>
                    <Badge tone={drive.data?.connected ? "success" : "warning"}>
                      {drive.data?.connected ? "Terhubung" : "Belum terhubung"}
                    </Badge>
                  </div>
                  <p className="muted">
                    Aplikasi hanya mengelola folder CRM yang ditentukan. Folder
                    tetap privat; user mengunduh melalui pemeriksaan akses CRM.
                  </p>
                  {!drive.data?.configured && (
                    <div className="callout warning">
                      <div>
                        <strong>OAuth aplikasi belum diisi</strong>
                        <p>
                          Isi GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, dan
                          redirect URI pada environment server, lalu restart
                          API. Secret tidak ditampilkan di console.
                        </p>
                      </div>
                    </div>
                  )}
                  <Button
                    busy={connecting}
                    disabled={!drive.data?.configured}
                    onClick={connect}
                  >
                    Hubungkan Google Drive <ExternalLink size={16} />
                  </Button>
                  {drive.data?.tlsDevelopmentOnly && (
                    <p className="small muted">
                      Koneksi database tanpa TLS hanya diizinkan dalam
                      development. Production memerlukan endpoint TLS.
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
            toast("Konfigurasi tersimpan sebagai versi baru.");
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
  const [value, setValue] = useState<any>(
      d.kind === "list" ? setting.value.join("\n") : setting.value,
    ),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const parsed =
    d.kind === "list"
      ? String(value)
          .split("\n")
          .map((v) => v.trim())
          .filter(Boolean)
      : d.kind === "number"
        ? Number(value)
        : value;
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await post(`/api/v1/admin/settings/${encodeURIComponent(d.key)}`, {
        value: parsed,
        version: setting.version,
        reason,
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
      title={d.label}
      description={`${d.group} · versi saat ini ${setting.version}`}
      onClose={close}
    >
      <form noValidate onSubmit={save} className="action-form">
        <FormError error={error} />
        <p className="muted">{d.description}</p>
        <label>
          Nilai baru
          {d.kind === "list" ? (
            <textarea
              rows={7}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="Satu pilihan per baris"
            />
          ) : d.kind === "boolean" ? (
            <Select
              value={String(value)}
              onChange={(e) => setValue(e.target.value === "true")}
            >
              <option value="true">Aktif</option>
              <option value="false">Nonaktif</option>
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
        <div className="config-diff">
          <span>
            Versi {setting.version} → {setting.version + 1}
          </span>
          <small>
            Nilai ini akan berlaku untuk pengaturan workspace. Snapshot dokumen
            dan transaksi historis tetap dipertahankan.
          </small>
        </div>
        <label>
          Alasan perubahan
          <textarea
            required
            minLength={5}
            maxLength={500}
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <div className="dialog-footer">
          <Button type="button" variant="secondary" onClick={close}>
            Batal
          </Button>
          <Button busy={busy}>
            Publish versi baru <Check size={15} />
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
    <Modal title="Riwayat konfigurasi" description={settingKey} onClose={close}>
      {q.isPending ? (
        <Skeleton />
      ) : q.error ? (
        <ErrorPanel error={q.error} />
      ) : q.data.items.length === 0 ? (
        <EmptyState description="Belum ada perubahan. Nilai default sedang digunakan." />
      ) : (
        <div className="history-list">
          {q.data.items.map((item: any) => (
            <div key={item.id}>
              <div>
                <Badge>Versi {item.version}</Badge>
                <small>
                  {item.actor_name} · {date(item.created_at, true)}
                </small>
              </div>
              <p>{item.reason}</p>
              <pre>{JSON.stringify(item.value, null, 2)}</pre>
              <Button variant="secondary" onClick={() => restore(item.value)}>
                Gunakan nilai ini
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
          <p>Siapa melakukan apa, kapan, dan bagaimana hasilnya.</p>
        </div>
        <Badge>
          <ShieldCheck size={13} /> Append-only
        </Badge>
      </div>
      <section className="table-panel">
        <div className="table-toolbar">
          <div className="inline-actions">
            <Input
              aria-label="Cari log"
              placeholder="Cari aksi, actor, request..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
            <Select
              aria-label="Filter actor log"
              value={actor}
              onChange={(e) => {
                setActor(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Semua actor</option>
              {(users.data?.items || []).map((u: any) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
            <Input
              aria-label="Log mulai"
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
            <Input
              aria-label="Log sampai"
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
            <Select
              aria-label="Urutan log"
              value={direction}
              onChange={(e) => {
                setDirection(e.target.value);
                setPage(1);
              }}
            >
              <option value="desc">Terbaru dahulu</option>
              <option value="asc">Terlama dahulu</option>
            </Select>
            <Select
              aria-label="Filter modul log"
              value={module}
              onChange={(e) => {
                setModule(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Semua modul</option>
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
              aria-label="Filter hasil log"
              value={result}
              onChange={(e) => {
                setResult(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Semua hasil</option>
              {["success", "failed", "denied"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </Select>
          </div>
          <span className="muted small">{q.data?.total || 0} event</span>
        </div>
        {q.isPending ? (
          <Skeleton />
        ) : q.error ? (
          <ErrorPanel error={q.error} retry={() => q.refetch()} />
        ) : q.data.items.length === 0 ? (
          <EmptyState description="Tidak ada log dengan filter ini." />
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Waktu</th>
                  <th>Actor</th>
                  <th>Aksi / modul</th>
                  <th>Hasil</th>
                  <th>Sumber</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {q.data.items.map((log: any) => (
                  <tr key={log.id} onClick={() => setSelected(log)}>
                    <td className="nowrap">{date(log.created_at, true)}</td>
                    <td>
                      <strong>{log.actor_name || "Anonymous / Sistem"}</strong>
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
          <span>Halaman {page}</span>
          <div>
            <Button
              variant="ghost"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              Sebelum
            </Button>
            <Button
              variant="ghost"
              disabled={page * 50 >= (q.data?.total || 0)}
              onClick={() => setPage(page + 1)}
            >
              Berikut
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
                ["Actor", selected.actor_name || "Anonymous / Sistem"],
                ["Role", selected.actor_role],
                ["Hasil", selected.result],
                ["Target", selected.target_id],
                ["Request ID", selected.request_id],
                ["Sumber", selected.source],
              ].map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{value || "—"}</dd>
                </div>
              ))}
            </dl>
            <h3>Detail aman</h3>
            <pre className="json-detail">
              {JSON.stringify(selected.detail, null, 2)}
            </pre>
            <p className="muted small">
              Password, secret, token, dan field sensitif tidak disimpan sebagai
              plaintext.
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
}
