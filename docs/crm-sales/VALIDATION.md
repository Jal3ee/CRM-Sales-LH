# Stagnant dan rotten days ? 19 Oktober 2026

Stagnant/rotten sudah live, release v0.6-health-20261019, migration 011. Stagnant = hari penuh pada stage yang sama; rotten = hari penuh tanpa aktivitas Tracking, meeting selesai atau proposal terkirim. Default 7/14 hari di Pengaturan > Pipeline. Badge, filter/sort, laporan per salesperson dan CSV tersedia. 15 unit, 32 integration dan 11 browser secara agregat lulus; browser publik/login/health-report juga lulus. Dummy hanya pada schema test atau mock browser, tidak di produksi.

# Produksi VPS — 19 Oktober 2026

Produksi aktif pada 19 Oktober 2026: https://crm-43-157-224-125.sslip.io/login. PostgreSQL 16.15/TLS, 22 tabel/10 migration, 1 akun/0 record bisnis dipindahkan dengan hitungan cocok. Backup VPS Drive terverifikasi; systemd aktif dan task Windows Disabled. Impor bisnis Excel asli belum di-commit. Callback Google Cloud produksi dan otorisasi Calendar belum dilakukan. Lihat VPS-DEPLOYMENT.md.

## Catatan sebelumnya (status hosting/backup lama digantikan pembaruan di atas)

# Verifikasi build v0.6 dan sumber

19 Oktober 2026. Dokumen ini mencatat pengujian yang dijalankan; bukan sertifikasi bebas bug atau seluruh roadmap PRD.

## Hasil

| Pemeriksaan | Hasil |
| --- | --- |
| TypeScript | Lolos |
| Build client/server | Lolos; bundle utama sekitar 600 KB / 187 KB gzip, admin/report dimuat terpisah |
| Unit | 15 lolos, termasuk 3 validasi deployment |
| Integration PostgreSQL | 31 lolos pada v0.4; backend/schema tidak diubah dalam v0.5 |
| Browser | 13 lolos secara agregat: 10 workspace sintetis dan 3 skenario API/PostgreSQL nyata, melalui run terpisah |
| Regresi laporan Tracking | Lolos ulang setelah memakai status Potential canonical |
| Regresi browser final | 12 browser tests lolos; laporan bento diulang setelah perapian nilai Rupiah ponsel, lolos |
| Dependency audit runtime | 0 vulnerability dilaporkan saat audit |
| Backup Drive asli | Upload, download, hash/dekripsi dan restore drill lolos |
| Database operasional | 1 akun, 0 record bisnis; schema dummy dibersihkan |
| Sembilan workbook sumber | Hash tidak berubah |

Integration v0.4 menambahkan source-direction, kota terkendali, kontak internasional, one-to-many project entry, ISO week boundary, stage/intensity independen, riwayat cursor sampai awal, meeting/version/Calendar retry dan network error, provider-specific OAuth state, request/file/sent guard Proposal-LoI, serta Partial-Full handover. Cakupan sebelumnya meliputi BANT lewat API/direct SQL, perpindahan gagal atomik, stale version, stage/handover/won, lost/rejected/reopen, timestamp, laporan/filter, arsip/restore/dependency, katalog, invoice/edit/issue/partial cash/reversal/void/amendment, undangan magang/mentor/expiry/own scope, ekspor privat, enkripsi/readback/dedupe/tamper/restore backup, matriks tujuh role, auth/CSRF/MFA/replay, sembilan profile impor, rollback, deduplikasi/lease, Configuration, saldo awal dan bulk 1.116 baris.

Browser live membuat lead dengan katalog Source, meneruskan Potential, drag ke Initial Meeting/Cold, memilih Warm dan melengkapi BANT, pindah CS/MoU/Hot, memeriksa status dan histori Potential, mengedit BANT melalui tab, membuat meeting, mencatat request proposal sebelum lampiran, melakukan handover Partial ke CL, menyetujui Deal, membuat/menerbitkan invoice, mengubah checklist Admin dan membuka laporan. Skenario lain menguji login magang/mobile dark/kalender kustom/denial finance serta MFA admin/undangan magang/filter Users/clear expiry. Tidak ada browser page error atau dialog native pada workflow utama. Dummy memakai schema crm_lh_test_* dan tidak mengisi schema operasional.

Screenshot desktop kanban/laporan dan mobile dark ditinjau. Tabel serta board memakai scroll internal saat ruang terbatas; tidak ada overflow halaman pada uji mobile. Kalender, dropdown, konfirmasi dan modal menggunakan komponen aplikasi. Browser file picker tetap fasilitas sistem. Screenshot dummy tidak berisi data bisnis asli.

Calendar adapter diuji dengan respons HTTP sintetis (termasuk duplicate-ID retry dan gangguan jaringan), tanpa membuat event/undangan nyata. Aktivasi Google Calendar API, redirect URI tambahan dan consent masih diperlukan sebelum sinkron live; lihat [FIELDS-WORKFLOW](FIELDS-WORKFLOW.md). Built server juga lolos health smoke dari output bundling tanpa menulis data bisnis.

## Backup dan operasi

Backup nyata pertama run d872b17e-df7f-4cf5-831d-20105ac1ca71 dipulihkan ke schema test baru: 19 tabel/0 record bisnis, tanpa session aktif. Snapshot ini dibuat sebelum migration 008; restore memakai versi migration yang sesuai. Verifikasi unduhan diulang setelah pengetatan readback; lolos. Windows task CRM-Sales-LH-DailyBackup terdaftar Ready, mengecek per jam dan mengikuti jadwal harian default 03:00 Asia/Makassar. Mesin/jaringan/user login tetap menjadi prasyarat scheduler lokal.

## Spesifikasi dan integritas

[validate_specs.py](../../tools/validate_specs.py) memeriksa tautan lokal, fence, tabel Markdown, encoding, 46 pasangan warna token light/dark dan SHA-256 sembilan workbook. [validation-report.json](validation-report.json) memuat hasil. Ini pengujian token statis, bukan audit seluruh kombinasi opacity/overlay atau aksesibilitas penuh. Parser membaca workbook asli tanpa mengubah atau merecalculate sumber; [import-source-verification.json](import-source-verification.json) berisi agregatnya.

Paket source dipindai terhadap credential database, OAuth secret serta encryption keys terkonfigurasi. File privat/runtime/node_modules/build/cache tidak dikemas. Dokumen dan paket disimpan ke Drive, metadata dibaca kembali sebelum handoff.

## Belum dibuktikan

Belum: deployment/cron produksi, koneksi TLS produksi pada provider ini, commit bisnis Excel asli/rekonsiliasi/sign-off, load test skala produksi, audit aksesibilitas menyeluruh, recovery bencana/cutover produksi, atau retensi backup otomatis. Impor sukses memakai adapter arsip sintetis; backup memakai Drive asli. Tidak menyamakan kedua bukti tersebut. Rincian aturan dan batas di [OPERATIONS](OPERATIONS.md) dan [IMPLEMENTATION](IMPLEMENTATION.md).

## Regresi UI v0.5

Bento form, Stage/Intensity required dan berdampingan pada 1440/390px; konfirmasi ringkas tanpa gap ekstra; Kembali dan Escape mempertahankan input; aksi buang menutup form; hide/show sidebar persisten dengan fokus keyboard; laporan desktop/light dan mobile/dark tanpa overflow/page error. Screenshot ditinjau, termasuk nilai Rupiah panjang. Alur dummy melalui meeting, proposal, handover, Deal, Piutang dan Admin Dokumen tetap lolos. Tidak ada data bisnis nyata ditambahkan.

## UI dan deployment v0.6

Form tanpa nested card diperiksa pada 1440px, 375/390px dan landscape 844px; light/dark, field columns, batas viewport dan footer tetap terlihat. Tiga regresi form/create/discard diulang setelah footer/body scroll diperbaiki. Build server berbasis named entries memastikan index dan preflight berada di path startup yang benar. Smoke built runtime mengembalikan 200 untuk health, root dan deep link SPA; API tidak dikenal tetap JSON 404, HSTS aktif. Ini pemeriksaan lokal, bukan deployment cloud.

TLS SSLRequest aktual ke endpoint port 6432 menjawab N. Production preflight memakai certificate verification dan gagal aman dengan DATABASE_TLS_OR_CONNECTION_FAILED; tidak ada downgrade, migration atau data bisnis yang ditulis. Blueprint/workflow baru disiapkan dan belum dibuat/diaktifkan pada provider. Pengujian TLS yang berhasil, login/upload/callback live serta load test Render masih menunggu akses hosting dan endpoint TLS.

Blueprint Render lolos validasi JSON Schema resmi `https://render.com/schema/render.yaml.json`. Workflow backup diparse dan opt-in gate diperiksa; belum dijalankan pada GitHub.

Regresi tambahan: perpindahan kanban menerapkan respons server pada board tanpa filter sebelum revalidasi, dengan pembaruan jumlah per kolom; invalidasi berulang dihapus. Board berfilter tetap dihitung ulang oleh API.

Run live terakhir untuk alur penuh lolos dalam sekitar 2 menit setelah cache kanban diperbaiki dan pemuatan catalog pada setiap record mutation dihapus. Dua skenario live lain (magang dan MFA/admin) lolos pada run sebelumnya. Assertion live memakai anggaran 15 detik untuk respons database shared; workflow 150 detik, tanpa retry otomatis. Versi final tetap belum diuji di hosting/cloud.

## Persiapan VPS

SSH22 berhasil handshake, tetapi authentication hanya publickey. Login password tidak tersedia; SSH agent lokal tidak aktif. Belum ada perubahan remote. Script inventory dan pemasangan public key lolos bash -n; service/timer diperiksa statis. Tidak mengklaim uji runtime systemd, PostgreSQL baru atau HTTPS karena akses server/domain belum tersedia.
