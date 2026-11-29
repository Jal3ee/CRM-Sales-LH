# Deployment VPS CRM Sales LH

Produksi aktif, 19 Oktober 2026 (Asia/Makassar).

- CRM: https://crm-43-157-224-125.sslip.io/login
- Console: https://crm-43-157-224-125.sslip.io/admin/login (MFA existing tetap berlaku)
- Magang: https://crm-43-157-224-125.sslip.io/intern/login
- Akun pertama: Maha, role Manager; gunakan password existing. Password/private key tidak disertakan.

## Arsitektur terpasang

```mermaid
flowchart LR
    U[Pengguna] -->|HTTPS 443| C[Caddy existing]
    C -->|127.0.0.1:3001| A[Node CRM]
    A -->|TLS terverifikasi 127.0.0.1:55432| D[PostgreSQL 16 / cluster crm]
    A -->|HTTPS| G[Google Drive / Calendar]
    T[Systemd timer] --> B[Backup terenkripsi harian]
    B --> G
```

Ubuntu 24.04, public 43.157.224.125. Aplikasi Mejaga dan AI existing tetap HTTP 200 sesudah Caddy reload. Global Node 20 dipertahankan. CRM memakai runtime khusus `/opt/crm-sales-lh/runtime/node/bin/node` (24.14.1), user non-root `crm-sales-lh`, release `/opt/crm-sales-lh/releases/v0.6.0-20261019`, symlink `/opt/crm-sales-lh/current`.

Database `crm_sales_lh`, schema `crm_lh`, PostgreSQL 16.15, cluster `16/crm`; database dan API hanya listen loopback. Role aplikasi bukan superuser dan tidak mendapat CREATEDB/CREATEROLE; DDL/migration dikelola administrator. Host SSL/SCRAM diwajibkan pg_hba. Driver memvalidasi sertifikat terhadap CA khusus, `rejectUnauthorized=true`. Tidak ada plaintext database produksi.

Caddy otomatis mengelola sertifikat HTTPS publik pada hostname sementara sslip.io. Caddyfile existing dibackup sebelum menambahkan satu block CRM, lalu divalidasi dan di-reload. Port firewall existing 22/80/443 dipertahankan; port database/API tidak dibuka publik.

Environment di `/etc/crm-sales-lh/production.env`, mode 0640 root:crm-sales-lh, di luar source/webroot. APP_ENCRYPTION_KEY dan BACKUP_ENCRYPTION_KEY existing dipertahankan agar credential Drive dan MFA tetap terbaca. CA private key hanya di `/etc/crm-sales-lh/pki` root 0700; aplikasi menerima CA certificate saja. SSH memakai existing key lokal dan pinned known_hosts; key cadangan tidak perlu dipasang.

## Migrasi dan bukti

Backup migrasi terenkripsi disimpan di Drive dan dibaca ulang; SHA-256 `1b13a5b6840fe0b8d57993f637815e1de04d6b34c152f653b5b7f689c5440043`. Pemulihan hanya di database baru kosong dan dalam satu transaksi; tujuan berisi schema ditolak. DDL berasal dari migration source terpasang, bukan SQL di backup.

Seluruh 22 tabel cocok hitungan baris: 1 akun, 0 record bisnis, 10 migration, beserta histori/impor dan integrasi tersimpan. Session dan lease lama tidak dipindahkan. Sumobase lama tetap untuk rollback. Ini migrasi database aplikasi; sembilan workbook Excel asli belum di-commit menjadi data bisnis karena matching PIC/relasi dan rekonsiliasi memerlukan review.

Build Linux/typecheck dan 15/15 unit tests lulus. Fixture memakai kunci uji sementara. Production preflight lulus: PG16, TLS, migration dan dekripsi credential. Public HTTPS, login Maha, cookie Secure/HttpOnly, All Leads/Potential/Tracking/Reports, finance API untuk Manager, JSON 401/404, sidebar hide/show, desktop/mobile tanpa overflow atau JavaScript page error telah diperiksa. MFA existing dipertahankan tanpa reset/bypass.

## Backup dan pemeliharaan

`crm-sales-lh.service` enabled/aktif dengan preflight sebelum startup. `crm-sales-lh-backup.timer` enabled/persistent memeriksa per jam; jadwal harian mengikuti Configuration, default 03:00 Asia/Makassar. Scheduler internal melakukan pemeriksaan tambahan dengan deduplikasi database yang sama.

Backup produksi `ddf65d8b-9326-456a-95f4-27c9dbe3a268` completed dan dibaca ulang dari Drive: hash, AES-GCM dan dekripsi valid, 22 tabel/0 record. Task Windows `CRM-Sales-LH-DailyBackup` Disabled setelah verifikasi. File migrasi terenkripsi hanya transit sementara; backup tetap di Drive. Kunci pemulihan dijaga administrator di luar source/paket handoff.

`crm-sales-lh-db-tls.timer` memeriksa sertifikat database bulanan dan memperbarui bila berlaku kurang dari 30 hari. CA tetap sama, certificate divalidasi sebelum diganti, lalu cluster CRM di-reload. Mendekati kedaluwarsa CA (10 tahun), service meminta rotasi administrator melalui error log. Pemeriksaan awal lulus. HTTPS renewal ditangani Caddy.

```bash
sudo systemctl status crm-sales-lh --no-pager
sudo journalctl -u crm-sales-lh -n 50 --no-pager
sudo systemctl list-timers 'crm-sales-lh*'
sudo journalctl -u crm-sales-lh-backup -n 30 --no-pager
sudo systemctl start crm-sales-lh-backup.service
```

Backup service mengikuti jam Configuration. Untuk manual, jalankan `node --import tsx tools/backup.ts run` sebagai user service dengan CRM_ENV_FILE produksi, dari direktori current. Jangan mencetak environment.

## Callback Google OAuth produksi

Drive refresh token existing bekerja dari VPS, termasuk backup nyata. Untuk menghubungkan ulang Drive dan mengaktifkan Calendar, buka Google Cloud Console → APIs & Services → Credentials → OAuth client aplikasi → Authorized redirect URIs. Tambahkan persis:

```text
https://crm-43-157-224-125.sslip.io/api/v1/drive/callback
https://crm-43-157-224-125.sslip.io/api/v1/calendar/callback
```

Authorized JavaScript origin jika diminta: `https://crm-43-157-224-125.sslip.io`. Aktifkan Calendar API dan lakukan consent dari Pengaturan → Integrasi. Redirect default aplikasi sudah memakai origin produksi; `.env.example` hanya template. Akses Google Cloud Console tidak tersedia melalui sesi ini, sehingga pendaftaran callback belum dilakukan. Calendar belum terotorisasi live; data meeting lokal CRM tetap bekerja.

## Rollback dan batas

Database lama tidak dihapus. Release berikutnya dapat memakai symlink current dan restart hanya CRM setelah preflight. Belum ada release VPS sebelum versi ini; source arsip tersedia di Drive. Jangan menimpa database produksi tanpa maintenance window dan backup terbaru. Restore drill aplikasi dibatasi schema test. Jangan memulihkan seluruh Caddyfile lama tanpa meninjau perubahan host lain setelah deployment.

Belum dilakukan: impor bisnis Excel asli, load test produksi, uji bencana VPS hilang total, retensi backup otomatis, otorisasi Calendar dan pendaftaran callback Google Cloud. Render/Neon kini arsip opsi hosting.


## Pembaruan stagnant/rotten

Stagnant/rotten sudah live, release v0.6-health-20261019, migration 011. Stagnant = hari penuh pada stage yang sama; rotten = hari penuh tanpa aktivitas Tracking, meeting selesai atau proposal terkirim. Default 7/14 hari di Pengaturan > Pipeline. Badge, filter/sort, laporan per salesperson dan CSV tersedia. 15 unit, 32 integration dan 11 browser secara agregat lulus; browser publik/login/health-report juga lulus. Dummy hanya pada schema test atau mock browser, tidak di produksi. Backup pra-deploy terenkripsi dc800b97-11a3-40bf-96d4-acb403e2fa66 diverifikasi dari Drive sebelum migration. Release lama v0.6.0-20261019 tetap tersedia; view/index baru bersifat tambahan. Angka aging merupakan kondisi saat dibaca, bukan snapshot historis periode laporan.
