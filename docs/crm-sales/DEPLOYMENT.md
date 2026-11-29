# Deployment CRM Sales LH v0.6

> Jalur aktif sudah diganti pengguna ke VPS dan database sendiri. Lihat [VPS-DEPLOYMENT](VPS-DEPLOYMENT.md). Rencana Render/Neon di bawah menjadi referensi alternatif; tidak ada service/provider tersebut yang dibuat.

Status 19 Oktober 2026 (Asia/Makassar): konfigurasi dan build siap diuji di hosting, **belum ada URL live**. Akun hosting belum tersedia pada sesi ini. Probe PostgreSQL SSLRequest ke endpoint Sumobase port 6432 kembali menjawab `N` (TLS tidak didukung). Production preflight menolak koneksi tersebut. Tidak ada data bisnis dimigrasikan atau konfigurasi database provider diubah.

## Jalur yang disiapkan: Render Free

Frontend dan API dijalankan dalam satu Node web service sehingga session cookie, CSRF, file download dan OAuth memakai satu origin HTTPS. Database tetap shared PostgreSQL 16 milik pengguna; seluruh file tetap Google Drive. Tidak ada database baru, paket berbayar atau resource cloud yang dibuat oleh konfigurasi ini.

[Render Free](https://render.com/docs/free) tidur setelah 15 menit tanpa request, sehingga akses pertama dapat lambat. Ini opsi uji akses tim, bukan jaminan uptime produksi. [Vercel Hobby](https://vercel.com/docs/plans/hobby) membatasi pemakaian personal nonkomersial sehingga tidak dipilih sebagai hosting gratis CRM bisnis. Perubahan ke paid hosting memerlukan keputusan pemilik.

## 1. Siapkan koneksi database

Pengguna mengonfirmasi Sumobase tidak menyediakan endpoint TLS/tunnel resmi. Pilihan yang diajukan adalah pindah ke Neon Free PostgreSQL 16 dengan TLS, atau tetap Sumobase melalui VPS/tunnel yang disediakan pengguna. Belum ada persetujuan pergantian provider atau pemindahan data. Tunnel harus berakhir di server atau jaringan privat database; TLS proxy pada VPS terpisah yang masih memakai koneksi plaintext melalui Internet ke Sumobase tidak memenuhi requirement ini. Browser HTTPS tidak mengenkripsi koneksi hosting ke PostgreSQL. Jangan mengatur `rejectUnauthorized=false` atau mengaktifkan `DATABASE_ALLOW_INSECURE_DEV` di hosting.

Endpoint database yang diberikan provider diisi hanya pada Environment hosting. Aplikasi memakai certificate verification. Jika diperlukan CA, encode PEM menjadi Base64 dan isi `DATABASE_CA_BASE64`. User aplikasi harus dapat mengakses schema `crm_lh`; sepuluh migration existing harus tetap tersedia. Preflight bersifat read-only dan tidak menjalankan migration.

## 2. Source dan service

1. Ambil ZIP source v0.6 dari handoff Google Drive. Ekstrak dan buat repository GitHub **private**, atau gunakan private repository milik organisasi yang sudah disiapkan.
2. Unggah source beserta `render.yaml`, `package-lock.json` dan `.github/workflows/daily-backup.yml`. Jangan mengunggah `.local`, `.analysis`, workbook bisnis atau file environment berisi rahasia. `.gitignore` mengecualikannya.
3. Pada Render, hubungkan repository yang dipilih lalu **New > Blueprint**. Pilih service `crm-sales-lh`, region Singapore, plan Free dari `render.yaml`.
4. Build: `npm ci --include=dev && npm run build`. Start: `npm run start:checked`. Health: `/api/health/live`. Aplikasi bind ke `0.0.0.0` dan port yang diberikan hosting. Auto deploy dimatikan agar push source tidak langsung mengganti aplikasi live.
5. Isi environment pada bagian berikut. Jangan gunakan `generateValue` untuk kunci enkripsi existing.

## 3. Environment

| Variable | Nilai yang diperlukan |
| --- | --- |
| `NODE_ENV` | `production` (sudah di Blueprint) |
| `HOST` | `0.0.0.0` (sudah di Blueprint) |
| `DATABASE_URL` | Connection string endpoint TLS dari provider |
| `DATABASE_ALLOW_INSECURE_DEV` | `false` (sudah di Blueprint) |
| `DATABASE_CA_BASE64` | CA PEM Base64 jika provider memerlukannya; selain itu tidak perlu |
| `APP_ENCRYPTION_KEY` | **Kunci existing yang sama**, dari environment lokal di luar webroot; dipakai untuk OAuth dan MFA yang sudah tersimpan |
| `BACKUP_ENCRYPTION_KEY` | **Kunci existing yang sama**, agar backup lama tetap bisa dibaca |
| `GOOGLE_CLIENT_ID` | OAuth client aplikasi existing |
| `GOOGLE_CLIENT_SECRET` | Secret OAuth aplikasi existing |
| `GOOGLE_DRIVE_FOLDER_ID` | Folder runtime Drive yang sudah dipakai |
| `APP_ORIGIN` | Kosongkan untuk memakai `RENDER_EXTERNAL_URL` otomatis; isi origin HTTPS jika memakai custom domain |
| `GOOGLE_REDIRECT_URI` | Opsional; default origin produksi + `/api/v1/drive/callback` |
| `GOOGLE_CALENDAR_REDIRECT_URI` | Opsional; default origin produksi + `/api/v1/calendar/callback` |

Jangan menyalin URL callback localhost dari environment development ke hosting. Jangan menambahkan prefix `VITE_` pada secret server. Kunci, password, dan OAuth secret tidak perlu ditempel ke chat atau source.

## 4. Google OAuth

Sesudah Render memberikan hostname sebenarnya, pada Google Cloud Console buka **APIs & Services > Credentials > OAuth 2.0 Client IDs > aplikasi CRM**. Tambahkan kedua Authorized redirect URIs berikut, dengan mengganti origin contoh menjadi URL service yang sebenarnya:

```text
https://HOSTNAME-SERVICE/api/v1/drive/callback
https://HOSTNAME-SERVICE/api/v1/calendar/callback
```

Pastikan Drive API dan Calendar API aktif. Saat aplikasi OAuth masih mode Testing, akun Google yang menghubungkan integrasi harus masuk daftar test users. Login CRM internal memakai username/password; pengguna CRM biasa tidak perlu login Google untuk membaca record. Calendar consent terpisah dari Drive. Koneksi Drive existing disimpan terenkripsi di database dan dapat dipakai jika kunci serta OAuth client tetap sama; lakukan reconnect bila token ditolak provider. Jangan mengirim undangan Calendar nyata dalam pengujian tanpa tujuan yang disepakati.

## 5. Backup saat free service tidur

Scheduler dalam web service berjalan saat proses hidup; layanan gratis yang tidur tidak menjamin jadwal harian. Workflow `.github/workflows/daily-backup.yml` disiapkan untuk pemeriksaan jadwal tiap jam secara terpisah dari web service. File ini **belum diaktifkan pada akun GitHub**.

Pada repository private, isi Actions secrets sesuai Environment di tabel di atas, lalu repository variable `APP_ORIGIN` dengan origin HTTPS yang sebenarnya. Set repository variable `CRM_BACKUP_ENABLED=true` hanya setelah TLS preflight lolos. Jalankan **Actions > CRM daily Drive backup > Run workflow** untuk verifikasi awal. Jadwal mengikuti `workspace.timezone`, `operations.backupHour` dan `operations.dailyBackup` dalam Configuration; nilai awal 03:00 Asia/Makassar. Jadwal Actions bisa tertunda dan memakai kuota akun; pantau status run. Penguncian `backup_day` mencegah duplikasi bila scheduler lokal/hosting juga hidup. Backup tetap terenkripsi dan diunggah serta dibaca balik dari Google Drive.

Windows scheduled backup existing tetap terpasang. Pemindahan tanggung jawab jadwal ke hosting/Actions dilakukan setelah run cloud berhasil dan pemilik menetapkan operasi yang dipakai.

## 6. Verifikasi sebelum membuka ke pengguna

Start checked menjalankan validasi HTTPS origin/callback, kehadiran environment, TLS terverifikasi, versi PostgreSQL 16, seluruh migration dan kemampuan membaca OAuth credential existing. Jika gagal, proses berhenti dengan kode aman, tanpa menampilkan connection string dan tanpa mengubah database.

Setelah service live: periksa `/api/health/live`, buka `/login`, login dengan akun existing, periksa akses role dan tautan langsung, status Drive, callback produksi, satu upload/download dummy di Drive, dan satu run backup cloud. Aktifkan Calendar hanya jika diperlukan. Uji CRUD/alur penuh memakai schema dummy terisolasi, bukan membuat invoice nyata sebagai smoke test. Belum ada pengujian live provider atau load test Render pada sesi ini.

Untuk rollback, deploy commit/release source sebelumnya dengan environment dan kunci yang sama. Jangan membalik migration atau menghapus record. Build v0.6 tidak menambahkan migration database.


## Alternatif database TLS yang menunggu pilihan pengguna

[Neon mendukung PostgreSQL 16](https://api-docs.neon.tech/reference/createproject) dan [mewajibkan SSL/TLS](https://neon.com/docs/connect/connect-securely), serta menyediakan [Free plan](https://neon.com/blog/neon-free-plan-1-gb-per-project). Jika dipilih, buat project PostgreSQL **16**, region dekat hosting (Singapore bila tersedia), kemudian simpan URL di Environment server. Jangan menerima default versi lain karena aplikasi menegakkan major 16.

Rencana cutover: buat backup terenkripsi terbaru pada Drive; siapkan schema kosong tujuan; salin hanya schema CRM beserta konfigurasi, akun, hash password, MFA dan integrasi terenkripsi; jangan menyalin session aktif. Pertahankan kunci enkripsi yang sama. Verifikasi jumlah record, master/config dan dekripsi kredensial, jalankan preflight TLS serta smoke login/Drive, lalu arahkan hosting ke database tujuan. Sumobase tidak dihapus agar rollback tetap tersedia. Tidak ada langkah cutover ini yang sudah dijalankan. Migrasi file bisnis Excel tetap pekerjaan terpisah sesuai format impor existing.
