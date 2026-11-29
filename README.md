# CRM Sales LH

CRM v0.6 berjalan dengan React/TypeScript + Hono/Node.js dan PostgreSQL **16.15**, schema terpisah `crm_lh`. Semua file aplikasi memakai Google Drive. [Status implementasi dan handoff](docs/crm-sales/IMPLEMENTATION.md) membedakan fitur nyata dari spesifikasi target. **Impor Excel** mengikuti sembilan format sumber: [panduan impor per modul](docs/crm-sales/IMPORT.md).

Field/workflow terbaru: [panduan v0.4](docs/crm-sales/FIELDS-WORKFLOW.md), termasuk profil perusahaan, stage/intensity terpisah, meeting Google Calendar, proposal dan handover.

[CRM produksi](https://crm-43-157-224-125.sslip.io/login) sudah aktif. [Panduan VPS](docs/crm-sales/VPS-DEPLOYMENT.md): PostgreSQL 16/TLS, backup harian systemd dan login existing sudah diverifikasi. Console `/admin/login`; magang `/intern/login`.

## Jalankan development

```powershell
npm ci
npm run db:check
npm run db:migrate
npm run dev
```

Buka `http://127.0.0.1:5173/login`. API pada port 3001. Workspace ini berisi source Node, bukan aplikasi PHP; `.htaccess` menolak penyajian source langsung lewat Apache.

Secret dibaca dari `~/.config/crm-sales-lh/.env` atau environment `CRM_ENV_FILE`, di luar webroot. `.env.example` berisi contoh aman tanpa credential. Akun pertama **Maha**, role **Manager**, memakai password yang diberikan pengguna; password disimpan sebagai hash. Console `/admin/login` memerlukan setup/verifikasi authenticator dan menampilkan recovery codes sekali pakai.

## Role

| Role | CRM utama | Piutang / Admin Dokumen | Pengaturan / Console |
| --- | --- | --- | --- |
| QL | Ya | Tidak | Tidak |
| CL | Ya | Tidak | Tidak |
| BD | Ya | Tidak | Tidak |
| Lead | Ya | Ya | Ya + MFA |
| Admin | Ya | Ya | Tidak |
| Analyst | Ya | Ya | Ya + MFA |
| Manager | Ya | Ya | Ya + MFA |

Analyst membaca data operasional dan dapat mengelola konfigurasi sesuai whitelist console. Won disetujui Lead/Manager. API, search, export, notification dan file download memeriksa akses server.

## Google Drive

OAuth aplikasi telah terhubung ke [folder runtime pilihan pengguna](https://drive.google.com/drive/folders/1KAoSYTlt8G44AK9p6O7wrYcTYDNZkx16). Dokumen/source handoff ada di [folder CRM Sales LH](https://drive.google.com/drive/folders/11VibH5kHV4E5NqWOvk--5bvEYQ1zCtK9). Credential OAuth dibaca dari environment server eksternal; `.env.example` tidak dibaca sebagai konfigurasi runtime.

[OPERATIONS](docs/crm-sales/OPERATIONS.md) menjelaskan BANT, kanban, SLA, CRUD, akun magang, laporan dan backup harian Drive. Login magang: `http://127.0.0.1:5173/intern/login`. Backup default 03:00 Asia/Makassar; worker produksi berjalan di VPS; task Windows lama Disabled. Kunci enkripsi backup tidak disertakan source.

## Verifikasi

```powershell
npm test
npm run test:integration
npm run test:e2e
npm run build
```

Integration tests menggunakan schema acak `crm_lh_test_*` dan membersihkannya. Browser tests menggunakan data sintetis. Login live akun Maha diuji terpisah tanpa membuat data bisnis. Browser QA memerlukan Chrome; lokasi executable dapat dikonfigurasi.

Database aplikasi sudah dipindahkan ke VPS dengan TLS terverifikasi: 22 tabel/10 migration, 1 akun dan 0 record bisnis; hitungan seluruh tabel cocok. Sumobase lama tetap untuk rollback/development. Backup VPS ke Drive terverifikasi dan task Windows lama Disabled. Data bisnis Excel asli tetap menunggu review PIC/relasi dan rekonsiliasi sebelum commit impor. Callback Google Cloud produksi dan otorisasi Calendar masih perlu diselesaikan; URL persis tercantum di panduan VPS.

## Dokumen target

- [PRD](docs/crm-sales/PRD.md)
- [Desain UI/UX](docs/crm-sales/DESIGN.md)
- [Arsitektur PostgreSQL 16 dan hosting](docs/crm-sales/ARCHITECTURE.md)
- [Migrasi Excel](docs/crm-sales/MIGRATION.md)
- [Rencana implementasi dan UAT](docs/crm-sales/DELIVERY.md)
- [Login User/Admin, Logs, dan Configuration](docs/crm-sales/ADMINISTRATION.md)

File Excel asli tetap utuh. [IMPLEMENTATION](docs/crm-sales/IMPLEMENTATION.md) adalah acuan status build; dokumen lain memuat target lengkap dan roadmap.


## Stagnant / rotten days

Stagnant/rotten sudah live, release v0.6-health-20261019, migration 011. Stagnant = hari penuh pada stage yang sama; rotten = hari penuh tanpa aktivitas Tracking, meeting selesai atau proposal terkirim. Default 7/14 hari di Pengaturan > Pipeline. Badge, filter/sort, laporan per salesperson dan CSV tersedia. 15 unit, 32 integration dan 11 browser secara agregat lulus; browser publik/login/health-report juga lulus. Dummy hanya pada schema test atau mock browser, tidak di produksi.
