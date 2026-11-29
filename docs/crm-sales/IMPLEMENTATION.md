# Stagnant dan rotten days ? 19 Oktober 2026

Stagnant/rotten sudah live, release v0.6-health-20261019, migration 011. Stagnant = hari penuh pada stage yang sama; rotten = hari penuh tanpa aktivitas Tracking, meeting selesai atau proposal terkirim. Default 7/14 hari di Pengaturan > Pipeline. Badge, filter/sort, laporan per salesperson dan CSV tersedia. 15 unit, 32 integration dan 11 browser secara agregat lulus; browser publik/login/health-report juga lulus. Dummy hanya pada schema test atau mock browser, tidak di produksi.

# Status implementasi v0.6 dan handoff

19 Oktober 2026. Acuan status build aktual. [OPERATIONS](OPERATIONS.md) menjelaskan aturan pipeline, CRUD, magang dan backup; [IMPORT](IMPORT.md) menjelaskan sembilan format Excel. Dokumen PRD/DESIGN/ARCHITECTURE memuat target yang lebih luas dan bukan bukti seluruh roadmap sudah selesai.

## Antarmuka dan setup hosting v0.6

Formulir dikoreksi menjadi satu kartu dengan satu grid field 12 kolom, tanpa kartu kecil per kelompok. Tab Potential, Stage/Intensity wajib berdampingan, konfirmasi dan sidebar tetap tersedia. Header/footer formulir tidak ikut hilang ketika field digulir. [DEPLOYMENT](DEPLOYMENT.md) memuat Blueprint Render Free, environment, callback Google, TLS preflight dan workflow backup cloud opsional. Hosting produksi sudah memakai VPS; lihat status terkini di bawah.

## Deployment VPS yang dipilih

Produksi aktif: https://crm-43-157-224-125.sslip.io/login. PostgreSQL 16.15/TLS, 22 tabel/10 migration, 1 akun dan 0 record bisnis berhasil dipindah dengan seluruh hitungan cocok. Build Linux, 15 unit, preflight, login Maha, cookie Secure/HttpOnly, empat halaman, finance API, sidebar dan mobile lolos. Backup Drive produksi terverifikasi; systemd aktif dan task Windows lama Disabled. [VPS-DEPLOYMENT](VPS-DEPLOYMENT.md) memuat operasi, rollback dan callback Google. Render/Neon tidak dipakai.

## Runtime

React 19/TypeScript/Vite, API Hono/Node.js, PostgreSQL produksi 16.15 pada schema crm_lh (development lama 16.14). Development `http://127.0.0.1:5173`, API 3001. Sepuluh migration diterapkan. Secret server berada di luar webroot/source pada `~/.config/crm-sales-lh/.env` atau CRM_ENV_FILE. `.env.example` hanya template. Apache menolak penyajian source. Source/doc handoff melalui Google Drive.

## Field dan workflow v0.4

[FIELD-WORKFLOW](FIELDS-WORKFLOW.md) menjelaskan profil perusahaan, source otomatis, kota, Project ID/entry terpisah per Potential, Funnel, format kontak, tab drawer, stage/intensity independen, meeting/Calendar, Proposal/LoI dan handover Partial/Full. Calendar live belum diotorisasi; meeting lokal dan adapter Calendar diuji dengan data sintetis.

## Fitur berjalan

| Area | Implementasi |
| --- | --- |
| Auth | Username/email + password scrypt, session opaque, CSRF/origin, cooldown, revoke, MFA TOTP dan recovery codes |
| Role | QL, CL, BD, Lead, Admin, Analyst, Manager; finance hanya Lead/Admin/Analyst/Manager; console Lead/Analyst/Manager + MFA; Analyst read-only operasional |
| Magang | Login khusus, nama/username, mentor, expiry, own-data scope, tanpa finance/console/impor massal; expiry dan mentor diperiksa server |
| Modul | All Leads, Outbound, Potential, Tracking, Ideation, BD, Request Documents, Sales Deal, Admin Dokumen, Piutang |
| Flow | Outbound > All Leads > Potential/Ideation/BD; Ideation/BD > Potential; autofill lewat relasi ID permanen |
| Pipeline | Kanban drag pointer/touch/keyboard, BANT gate Warm/Hot API+database, status Potential yang sama, approval Deal dan closure reason |
| SLA | Timestamp masuk/tahap/handover/closed/lost/rejected, histori append-only, deadline snapshot per tahap, overdue dan durasi kalender |
| Deal | Approval Lead/Manager atomik/idempotent membuat Deal, checklist Admin dan billing draft; penerbitan invoice eksplisit |
| Keuangan | Invoice draft/issued/void, partial cash settlement, exact decimals, concurrent lock, reversal dan amendemen Deal dengan audit |
| CRUD | Create/edit sesuai modul; arsip/restore dengan alasan dan dependency guard; financial immutable fields tidak diedit sembarang |
| Dokumen | Queue, hasil file sebelum Completed, checklist status/applicability/alasan, attachment Drive |
| Tabel | Search, advanced filter, sort whitelist, pagination, ukuran halaman, export mengikuti filter; console user/log juga search/filter/urutan |
| Reports | Semua waktu/default, filter salesperson/period/status/source/produk/SLA/nominal, nilai Deal, cycle time, stage duration dan finance sesuai akses |
| Master/config | 14 kelompok typed/versioned/reason/history/revert; source/channel/industri/produk/kategori closure memakai katalog |
| Logs | Read/action/auth/failure/denied, masking, append-only trigger dan audit dalam transaksi mutasi |
| Drive | OAuth aplikasi terhubung, refresh encrypted, subfolder per record, upload/download protected, export dan backup |
| Backup | Konsisten PostgreSQL, gzip+AES-GCM, Drive readback/hash/decrypt verification, dedupe harian, retry, UI status, Windows scheduler dan restore drill terisolasi |
| Impor | Sembilan profil sumber/header, preview, PIC/relasi manual, arsip Drive, bulk transaction, deduplikasi/lease/provenance dan snapshot saldo awal |
| Feedback | Kalender/dropdown/konfirmasi/modal aplikasi, pending/error/success, skeleton/empty, focus/keyboard, light/dark/mobile/reduced motion |

Akun awal Maha/Manager tetap menggunakan password yang diberikan pengguna, disimpan hanya sebagai hash. Tidak membuat akun magang atau data bisnis contoh dalam schema operasional.

## Drive dan backup nyata

Root runtime pilihan user: [folder file CRM](https://drive.google.com/drive/folders/1KAoSYTlt8G44AK9p6O7wrYcTYDNZkx16). OAuth aplikasi telah terhubung; ini berbeda dari konektor Drive percakapan. Binary runtime hanya transit di memori dan disimpan di Drive; PostgreSQL menyimpan metadata. Tidak ada fallback disk/R2/S3.

Root handoff: [spesifikasi dan source CRM](https://drive.google.com/drive/folders/11VibH5kHV4E5NqWOvk--5bvEYQ1zCtK9). Source yang dikemas tidak memuat credential, data runtime, node_modules atau environment privat.

Backup pertama `d872b17e-df7f-4cf5-831d-20105ac1ca71` benar-benar diunggah, diunduh, diverifikasi dan dipulihkan ke schema test baru: 19 tabel/0 record bisnis, tanpa sesi aktif. Jadwal default 03:00 Asia/Makassar dengan pemeriksaan per jam. Systemd VPS aktif; task Windows lama Disabled setelah backup produksi terverifikasi. Detail kunci, retensi, cakupan snapshot dan pemulihan ada di OPERATIONS.

## Verifikasi v0.4

Typecheck dan build client/server berhasil. 12 unit tests dan 31 integration tests lolos; mencakup BANT API/direct SQL, failed move atomicity, version conflict, alur stage/handover/won, laporan, archive, finance, intern/mentor/expiry, backup readback/dedupe/tamper/restore, sembilan format impor, rollback dan izin tujuh role. Uji bulk 1.116 baris dan concurrent settlement/import tetap lolos.

Browser tests memakai API sintetis untuk skenario UI umum dan API/PostgreSQL sungguhan dalam schema test untuk workflow bisnis. Tidak menggunakan akun Maha untuk dummy transaksi. Hasil final browser dan visual ada di [VALIDATION](VALIDATION.md). Backup live dan drill berjalan terpisah dari adapter sintetis impor. Data bisnis asli belum diimpor.

## Batas operasional

Database VPS produksi mewajibkan TLS terverifikasi dan HTTPS publik aktif. Endpoint Sumobase lama hanya untuk development/rollback. Pendaftaran callback produksi melalui Google Cloud dan otorisasi Calendar belum dilakukan. Detail status deployment di atas menggantikan catatan hosting historis pada bagian antarmuka.

Belum diimplementasikan: normalisasi/merge company-contact penuh, scope tim hierarkis, email delivery, SLA business hours/hari libur, reminder/escalation otomatis, retensi backup otomatis, withholding/credit notes, rekonsiliasi saldo legacy menjadi ledger, multi-currency, multi-invoice allocation UI dan restore yang menimpa produksi. Bukan semua setting target sudah menjadi job otomatis.

Database aplikasi existing sudah dipindahkan. Data bisnis Excel asli belum diimpor; sembilan workbook tidak diubah. Impor asli memerlukan matching/review PIC dan relasi, financial sign-off dan cutover. Outbound/Tracking belum memiliki format impor sumber tersendiri karena workbook sumber tidak disertakan. File revisi tidak otomatis di-merge. Configuration tidak membuat akun atau menimpa setting aktif.
