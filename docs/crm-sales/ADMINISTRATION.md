# Login, Activity Logs, dan Configuration

> Pembaruan build v0.4: lihat [IMPLEMENTATION](IMPLEMENTATION.md) dan [OPERATIONS](OPERATIONS.md) serta [FIELDS-WORKFLOW](FIELDS-WORKFLOW.md) untuk perilaku nyata terbaru. Stage/intensity kini independen dan wajib; profil, meeting, proposal, handover serta minggu masuk sudah dibangun; bagian target/roadmap di bawah tidak menyatakan semuanya telah diimplementasikan.

Versi 1.2 · 18 Oktober 2026 · Tambahan kebutuhan pengguna: login user, login admin, log seluruh aksi, dan Configuration untuk seluruh pengaturan aplikasi. Dokumen ini melengkapi PRD, DESIGN, ARCHITECTURE dan DELIVERY; ketentuan di sini menggantikan usulan login Google-only dan audit terbatas pada versi awal.

> Keputusan build 1.2: role final QL/CL/BD/Lead/Admin/Analyst/Manager; seluruh file memakai Google Drive. Login aktif username/password. Status implementasi v0.1, runtime Node, schema crm_lh dan pekerjaan lanjutan ada pada [IMPLEMENTATION](IMPLEMENTATION.md); target lama tidak menyatakan seluruhnya sudah dibangun.

## 1. Login user dan admin — FR-13

| Portal | Route | Pengguna | Perilaku |
| --- | --- | --- | --- |
| Login User | `/login` | Semua akun aktif yang mempunyai akses CRM | Email + password; Google opsional jika diaktifkan; masuk beranda sesuai role/team |
| Login Admin | `/admin/login` | Akun dengan `admin.access` | Email + password atau provider terkonfigurasi, kemudian MFA/step-up; masuk `/admin/overview` |
| Aktivasi akun | `/activate` | Penerima undangan | Token sekali pakai, identity verification, set password sendiri; tidak memilih role |
| Lupa/reset password | `/forgot-password`, `/reset-password` | Akun yang memenuhi kebijakan | Respons generik, token singkat sekali pakai, revoke session setelah reset |
| Profil & keamanan | `/profile/security` | Akun sendiri | Ganti password, pengaturan MFA, daftar sesi, logout sesi lain |

Kedua portal memakai satu identitas user, satu sistem auth, dan permission server yang sama. Route admin bukan bukti privilege. Login user tidak memberi hak admin; memasukkan URL admin langsung tetap memerlukan role dan elevated session yang valid. Akun admin dapat menggunakan portal user untuk pekerjaan bisnis hanya sesuai role bisnis yang dimilikinya.

**Admin Sistem** berbeda dengan **Document/Admin operasional** yang menangani berkas deal. Label sidebar dan daftar role harus menuliskan perbedaan ini. Document/Admin tidak otomatis mempunyai `admin.access`, akses konfigurasi keamanan, atau izin mengubah role.

Kebutuhan akun dan sesi:

- Tidak ada public sign-up; endpoint sign-up generik harus dibatasi invitation/server authorization, bukan hanya menyembunyikan tombol.
- Admin dengan `users.manage` membuat undangan, assign role/team, menonaktifkan akun, dan revoke sesi. Tidak bisa melihat password user. Password disimpan sebagai hash melalui library auth, tanpa plaintext atau enkripsi reversible.
- Password utama dipilih sendiri saat aktivasi; jangan membuat akun default `admin/admin` atau mengirim password dalam log. Admin pertama dibootstrap melalui CLI operator terotorisasi, dengan token aktivasi sekali pakai dan audit, lalu jalur bootstrap ditutup.
- Provider Google menjadi opsional. Linking akun memerlukan identity verification/reauthentication, bukan sekadar email yang sama dari input pengguna.
- Login admin mewajibkan MFA; usulan TOTP + recovery codes sekali pakai. Akun admin pertama yang belum enroll hanya boleh masuk flow enrollment, belum boleh membuka console.
- Usulan batas sesi: user idle 30 menit/absolute 12 jam, elevated admin idle 15 menit/absolute 8 jam. Nilai dapat diperketat melalui Configuration; aksi role/security/secret/recovery memerlukan reauthentication baru, usulan maksimal 5 menit.
- Salah password, akun tidak ditemukan, dan akun nonaktif mendapat pesan autentikasi publik yang generik. Detail alasan ada pada security log yang dibatasi. User yang sudah terautentikasi tetapi tanpa hak admin mendapat 403.
- Login gagal berulang memakai rate limit dan cooldown; kebijakan dapat diatur dalam rentang aman. Semua keberhasilan/kegagalan login, MFA, aktivasi, reset, logout dan pencabutan sesi dicatat.
- Reset/activation delivery menggunakan kanal identitas yang disetujui. Transactional email auth adalah cakupan tersendiri dari integrasi sales email; perlu provider dan budget nyata. Pada pilot tanpa email provider, operator membagikan tautan aktivasi melalui kanal terverifikasi; UI tidak boleh mengaku email sudah dikirim.
- Role/security change, password reset dan account disable mencabut sesi terkait sesuai kebijakan. Menonaktifkan atau mencabut akses admin terakhir yang aktif ditolak, termasuk dua perubahan serentak.

**AC-10:** user biasa ditolak dari seluruh endpoint admin; admin wajib MFA; role tidak bisa dinaikkan dari request login/register; session revocation berlaku pada request berikutnya; tidak ada account/password default publik.

## 2. Logs seluruh aksi — FR-14

Activity Logs mencatat seluruh aksi bermakna dalam aplikasi beserta hasilnya. Ini mencakup aksi yang berhasil, gagal, ditolak, dibatalkan secara eksplisit, serta proses otomatis. Hover, setiap ketukan tombol, animasi frame dan background asset fetch bukan aksi bisnis; tidak direkam sebagai clickstream pribadi.

| Kategori | Event yang wajib dicatat |
| --- | --- |
| Authentication/security | Login/logout, MFA/recovery, failed authentication, reset/activation, revoke session, access denied, perubahan security policy |
| Read/navigation | Membuka halaman/data, list/detail, pencarian yang dikirim, apply/reset filter, sort, pagination, buka laporan; metadata tanpa isi query sensitif |
| Create/update/lifecycle | Seluruh create/edit/archive/restore, assignment, merge, promote, transition, handover/intervention, approve/reject, won/amend/cancel |
| Dokumen/file | Request/review/revision/completion, upload init/finalize/fail/cancel, download authorization, preview, link/unlink; jangan simpan binary |
| Finance | Billing/issue/void, payment verify, allocation/reversal, opening replacement, collection action, export |
| Admin/config | User/role/team, permission, seluruh draft/save/publish/revert setting, secret rotation metadata, maintenance toggle, audit read/export |
| Import/export/job | Start/progress checkpoint/complete/fail/cancel, review decision, retry/dedupe, backup/restore operator event yang diintegrasikan |
| UI action tanpa API domain | Perubahan theme, simpan view, tindakan batal dan perpindahan halaman dikirim melalui telemetry allowlist; receipt server dicatat dengan asal client |

Satu aksi pengguna dapat menghasilkan beberapa event terhubung: intent UI, keputusan API, hasil domain. Hubungkan dengan `action_id`, `request_id`, dan parent event; jangan menghitungnya sebagai tiga perubahan bisnis. Background poll dicatat sebagai `system.poll`, bukan seolah user membuka data secara manual. Browser-close atau event yang tidak sampai server tidak boleh diklaim telah terekam; telemetry client bukan bukti otoritatif transaksi.

### 2.1 Struktur event

Field minimum: event UUID, action/request/correlation ID, waktu server UTC, occurred_at client opsional, actor ID nullable untuk anonymous, actor type `user/system/service/anonymous`, effective role/scope, portal `user/admin`, session reference yang dihash, module, action code, target type/ID, result `success/failed/denied/cancelled/pending`, reason/error code aman, source `api/client/job/operator`, duration dan aggregate version bila ada.

Untuk mutasi, simpan field-level before/after yang diizinkan dan alasan. Untuk auth/query/file, simpan metadata minimum: jangan simpan password/hash, cookie/token, MFA secret/recovery code, reset URL, secret value, isi file atau raw pencarian/contact data. Field PII pada perubahan ditutup/masked secara default dan hanya boleh dibuka role auditor berizin sesuai kebutuhan. IP/user-agent, bila diperlukan untuk security investigation, dibatasi akses/retensi terpisah dan tidak dianggap identitas pasti.

### 2.2 Ketahanan dan hak akses

- Event mutasi sukses berada dalam transaksi yang sama dengan perubahan bisnis; gagal menulis audit membatalkan mutasi. Failure/denied events ditulis pada transaksi terpisah setelah rollback agar tidak hilang bersama transaksi gagal.
- Log akses/read dan security ditulis durable sebelum response sensitif atau hasil autentikasi dikembalikan. Bila sink wajib tidak tersedia, tolak aksi kritis dengan 503 dan tandai gangguan observability melalui fallback operasional; jangan tampilkan pesan “tercatat” yang tidak benar.
- Semua event aplikasi otoritatif dicatat tanpa sampling. Pagination dan background polling menambah volume log/query; capacity plan wajib dihitung ulang. Edge/CDN traffic sebelum mencapai aplikasi memerlukan log provider tersendiri dan tidak boleh diklaim tercakup otomatis.
- Append-only; user/admin UI tidak dapat edit/hapus baris log. Koreksi menambah event baru. Retention/archive job terotorisasi dicatat dengan manifest/count/hash dan alasan, termasuk saat setting retensi berubah.
- Hak khusus `audit.read`, `audit.export`, `security_logs.read`, `audit.finance.read`. Admin sistem tidak otomatis melihat payload finansial/PII. Melihat, mencari atau mengekspor log juga menghasilkan access event.
- Hindari recursion: middleware mencatat satu event untuk request pembaca log/ingest; internal INSERT log sendiri bukan request baru. Client tidak boleh memalsukan actor, result otoritatif, atau server timestamp.

### 2.3 Halaman Activity Logs

Route `/admin/logs`, dengan subview aktivitas, keamanan/auth, finance sesuai permission, config, import/jobs. Filter: tanggal/timezone, actor, role, portal, module, action, hasil, target ID, request/action ID. Server pagination/cursor, default 50; export asinkron untuk rentang besar dengan permission dan alasan.

Row memuat waktu, actor, action, target, result dan source. Detail drawer memuat safe diff, alasan, chain event, version dan request code. Payload tersembunyi mempunyai label “Disamarkan”; tidak tampil sebagai nilai kosong. State loading, no result, no permission, service unavailable, export queued/ready/failed mengikuti DESIGN.

**AC-11:** setiap aksi dalam registry mempunyai event; success mutation dan audit commit bersama; failed/denied tetap tercatat; retry diberi hubungan tanpa menggandakan mutasi; user tidak bisa mengubah log atau mengirim success/actor palsu; read/export logs tidak recursion.

## 3. Configuration seluruh pengaturan — FR-15

Configuration adalah satu pusat pengaturan dengan pencarian dan kelompok yang mudah dipahami. Semua business setting yang sebelumnya hardcoded dipindahkan ke registry typed. Setting infrastruktur/deployment tetap terlihat sebagai metadata/status dengan pengelolaan sesuai izin; bukan editor SQL, kode bebas, atau penampil secret.

| Kelompok | Setting yang dikelola |
| --- | --- |
| General/workspace | Nama/logo, locale, timezone, currency default, date/number display, tahun/periode reporting |
| Users/access | Undangan, status user, tim, role, permission, scope own/team/all, assignment defaults |
| Authentication/security | Login provider, invitation policy, password policy, MFA, session TTL/idle, reauthentication, cooldown/rate limits dalam rentang aman |
| Master data | Sektor, skala company, produk/variant, source taxonomy/alias, channel, In/Out mapping, loss/reject reasons, lokasi/divisi |
| Workflow/pipeline | Stage order/active, temperature, outcome labels, transition guards/required fields, handover, approval/won gates |
| Fields/forms | Label/helper, field required/optional per role/stage, visibility dan custom field typed; core invariants tidak dapat dimatikan |
| Outbound/BD/Ideation | Campaign/category, work statuses, assignment, default view, brief/review fields |
| Tasks/SLA/calendar | Durasi per stage/doc/request kind, jam kerja, hari libur, pause/escalation, reminder thresholds, stagnation rules |
| Documents/Admin | Jenis dokumen/request, templates/checklist version, applicability, review/approval, storage limits dan allowlist tipe |
| Commercial/Finance | Approval matrix, product pricing defaults bila digunakan, billing schemes, invoice numbering/prefix, due rules, currency, settlement/tax mappings, aging buckets, verification policy |
| Notifications | Kategori, penerima/escalation, waktu/digest, channel aktif, template teks; auth/security mandatory notifications tidak dapat dimatikan user |
| Appearance/preferences | Branding, light/dark/system defaults, density, table columns, default dashboard, reduced-motion preference; personal override scope jelas |
| Reports/export | Definisi metrik versioned, reporting period/week method, saved shared views, format/batas export dan permission |
| Import/data quality | Mapping template, normalization/alias, duplicate candidate rules, review thresholds, batch/file limits, legacy field handling |
| Logs/audit/retention | Kategori registry, akses, masked-field policy, retensi/archive, export limits; audit inti tidak dapat dimatikan |
| Integrations | Provider aktif, connection status, test connection, credential reference/rotation; email auth, OAuth, storage, webhook opsional |
| Operations | Maintenance window, quota thresholds, job schedule/batch/retry, backup/restore status dan target retensi sesuai provider |

Tarif/aturan pajak tidak diisi otomatis tanpa Finance owner. Konfigurasi invoice/numbering yang telah digunakan tidak boleh mereset sequence dan menghasilkan nomor duplikat. UI labels boleh berubah, stable machine codes dan foreign key tidak ikut berubah. Bucket laporan boleh disesuaikan melalui kebijakan versioned; laporan historis menampilkan policy/as-of yang dipakai.

### 3.1 Perilaku dan governance

Setiap setting mempunyai `key`, group, type/schema, default, effective value, scope `system/workspace/team/user`, owner permission, validation/range, sensitivity, version, effective_at, siapa/waktu mengubah, dan applicability. UI menunjukkan nilai inherited versus override dan dampak perubahan.

Flow: edit draft → validasi → preview diff/impact → publish dengan expected version → audit + refresh affected modules. Setting berisiko (auth, role, finance, workflow/required fields, retensi, maintenance) memerlukan reauthentication dan alasan. Publikasi finansial membutuhkan permission Finance; system admin tidak dapat melewati hak bisnis tersebut.

Revert membuat versi baru dari versi yang dipilih; tidak menghapus histori. Effective date/policy version menjaga dokumen, invoice, SLA dan transaksi lama tetap memakai aturan yang tepat. Penonaktifan item master yang sudah direferensikan memakai inactive, bukan delete. Tidak boleh menghapus mandatory guard keamanan, audit, relasi/ledger constraint, atau admin terakhir.

Perubahan field custom disimpan pada field definitions/version dan values typed, bukan `ALTER TABLE` dari role runtime. Computed field hanya memakai ekspresi DSL terbatas/allowlisted bila diimplementasikan, tanpa arbitrary SQL/JS. Invalid dependency atau cycle ditolak.

Secret manager menyimpan credential sebenarnya. Console hanya memperlihatkan configured/missing, provider, fingerprint/last rotated, dan permissioned replace/test action. Secret tidak kembali lewat GET, browser bundle, diff atau log. Setting deployment-only seperti database endpoint/binding, DDL, encryption key dan provider plan ditandai “Dikelola deployment” dengan status; mengubahnya perlu prosedur deployment, bukan save biasa. Runtime tidak memperoleh superuser agar semua setting terlihat dapat diedit.

**AC-12:** seluruh business setting terdaftar dan dicari dari Configuration; API memvalidasi scope/type/permission/version; perubahan memberi dampak lintas modul sesuai policy; secrets tak pernah terbaca; dua edit bersamaan mendapat conflict; rollback berjejak; core guard tidak bisa dimatikan.

## 4. Console admin dan interaksi

```text
Admin Console
  Overview                  kesehatan app, request/job error, quota summaries
  Users & Teams             status, role, invite, sesi
  Roles & Permissions       matrix module/action/scope
  Configuration             search + kelompok settings
  Activity Logs             aktivitas/auth/config/job dan finance sesuai izin
  Imports & Data Quality    batch, exceptions, review
  Operations                status backup, jobs, maintenance

Configuration / Workflow
[Cari pengaturan…]  [Scope: Workspace]  [Draft / Published]
Kelompok | Setting + helper + inherited/default | editor
Footer: Belum disimpan  [Batalkan] [Tinjau perubahan]
Review: diff + effective date + dampak + alasan  [Publish]
```

User login memakai form ringkas tanpa panel promosi besar: email, password show/hide, masuk, lupa password, bantuan; tautan login admin sekunder. Admin login memakai heading/konteks berbeda dengan komponen tema yang sama, dilanjut MFA. Paste/password manager didukung. Login/loading/error/locked/session-expired/token-expired/recovery success semua mempunyai feedback dan focus recovery. Redirect target hanya route internal yang diizinkan; role gate berlaku setelah login.

URL `/admin` dicadangkan untuk console sistem. Modul checklist dokumen operasional memakai `/deal-admin` agar tidak bentrok dengan login/dashboard admin.

## 5. Data, API dan pengujian

Tambahan model: `user_invitations`, auth-native credential/MFA/recovery/session entities sesuai schema library, `action_registry`, `action_logs`, `setting_definitions`, `setting_versions`, `setting_overrides`, `configuration_drafts`, `configuration_publications`, dan `secret_references` tanpa secret value. `action_logs` menyimpan semua action; `audit_events` tetap authoritative mutation record, ditautkan via action_id agar tidak menduplikasi payload. Typed config dan catalog existing tetap dipakai; registry mengarahkan ke pemilik data, bukan menyimpan copy setting yang saling berbeda.

API usulan: auth library routes untuk sign-in/sign-out/reset/activation/MFA, dengan portal-intent dan server role gate; `GET /api/v1/admin/overview`, `/users`, `/roles`, `/logs`, `/settings`; commands invite/disable/revoke-role; `POST /admin/settings/drafts`, `POST /admin/settings/drafts/:id/publish`, `POST /admin/settings/:key/revert`; permissioned log export dan secret replace/test. `POST /api/v1/client-actions` hanya menerima action code/schema allowlisted dan deriving actor dari sesi. Public settings endpoint hanya memuat branding/provider capability yang aman.

UAT tambahan: user→admin access denied, admin enrollment/MFA/recovery, invited-only activation, reset-token reuse/expiry, last-admin concurrent removal, revoked session, malicious role payload, all registered actions success/fail/denied/read/job/client, log outage, sensitive masking, audit-reader recursion, config inherited/override, invalid setting type/cycle, concurrent publish, policy version/history, secret GET/export, configuration revert dan no-privilege side effects.

Kelayakan free hosting harus diukur ulang: password hashing/MFA dan semua-action logging menambah CPU, statement dan storage. Gunakan konfigurasi hash yang aman dari library, bukan memperlemah hashing agar lolos Worker Free. Jika perlu, pindahkan auth/runtime ke plan/backend yang sesuai; email delivery dan log archive mempunyai kuota/budget tersendiri. Referensi kemampuan library: [email/password](https://better-auth.com/docs/authentication/email-password) dan [2FA](https://better-auth.com/docs/plugins/2fa). Belum ada autentikasi atau fitur admin yang dijalankan pada sistem nyata.
