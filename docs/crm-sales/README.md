# Produksi VPS — 19 Oktober 2026

Produksi aktif pada 19 Oktober 2026: https://crm-43-157-224-125.sslip.io/login. PostgreSQL 16.15/TLS, 22 tabel/10 migration, 1 akun/0 record bisnis dipindahkan dengan hitungan cocok. Backup VPS Drive terverifikasi; systemd aktif dan task Windows Disabled. Impor bisnis Excel asli belum di-commit. Callback Google Cloud produksi dan otorisasi Calendar belum dilakukan. Lihat VPS-DEPLOYMENT.md.

## Catatan sebelumnya (status hosting/backup lama digantikan pembaruan di atas)

# Update v0.4

Field dan workflow terbaru: [FIELDS-WORKFLOW](FIELDS-WORKFLOW.md), termasuk setup Calendar yang belum diotorisasi live.

Acuan build: [IMPLEMENTATION](IMPLEMENTATION.md). Aturan pipeline, CRUD, magang dan backup harian: [OPERATIONS](OPERATIONS.md). Validasi terbaru: [VALIDATION](VALIDATION.md). OAuth runtime sudah terhubung; data bisnis asli belum dimigrasi.

# CRM Sales LH — Spesifikasi produk

Versi 1.2 · 18 Oktober 2026 · Bahasa produk: Indonesia · Zona waktu usulan: Asia/Makassar.

Paket ini merancang CRM untuk menggantikan pekerjaan lintas Excel dengan satu sumber data: **shared PostgreSQL 16**. Dokumen disesuaikan dengan sembilan workbook dan alur pengguna. Build v0.4 berjalan lokal pada schema crm_lh di PostgreSQL 16.14 dengan fitur impor per modul. Deployment publik dan pemindahan data bisnis belum dijalankan; status kode nyata ada pada IMPLEMENTATION.md dan IMPORT.md.

| Dokumen | Isi | Pembaca |
| --- | --- | --- |
| [IMPLEMENTATION.md](IMPLEMENTATION.md) | Status build, role final, Drive, verifikasi dan handoff | Semua pembaca |
| [IMPORT.md](IMPORT.md) | Impor sembilan format, langkah review, deduplikasi dan batas legacy | Operator, data owner, developer |
| [PRD.md](PRD.md) | Tujuan, workflow, aturan bisnis, hak akses, kebutuhan tiap modul, acceptance criteria | Product owner, seluruh pengguna, developer, QA |
| [DESIGN.md](DESIGN.md) | Arah visual, light/dark, navigasi, wireframe, interaksi, motion, feedback, error, aksesibilitas | Designer, frontend developer, QA |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Hosting, stack usulan, diagram sistem, model data, transaksi, API, keamanan, operasi | Developer, DBA, DevOps |
| [MIGRATION.md](MIGRATION.md) | Temuan Excel, pemetaan kolom, deduplikasi, rekonsiliasi, cutover, rollback | Data owner, DBA, developer |
| [DELIVERY.md](DELIVERY.md) | Urutan implementasi, dependensi, skenario UAT, keputusan yang perlu divalidasi | Product owner, tim delivery |
| [ADMINISTRATION.md](ADMINISTRATION.md) | Login User/Admin, logs seluruh aksi, Configuration seluruh pengaturan | Product owner, admin, developer, QA |
| [source-inventory.json](source-inventory.json) | Header, hitungan struktur, kategori, SHA-256 seluruh sumber | Developer/data engineer |
| [source-quality.json](source-quality.json) | Agregat kualitas data dan master configuration | Developer/data owner |
| [VALIDATION.md](VALIDATION.md) | Cakupan verifikasi dokumen dan batas pekerjaan yang belum diuji | Seluruh pembaca |

## Keputusan inti

1. All Leads adalah direktori lead utama; perusahaan, kontak, lead, dan opportunity dibedakan. Satu perusahaan dapat memiliki beberapa lead dan opportunity yang sah.
2. “Pindah” antar modul berarti membuat hubungan atau mengubah status dengan riwayat; data asal tetap dapat dibuka. Nama perusahaan dan nomor baris tidak digunakan sebagai foreign key.
3. Potential menjadi pusat opportunity. Tracking menambah aktivitas pada opportunity yang sama. Ideation dan BD dapat dimulai dari All Leads dan diteruskan ke Potential.
4. Won membuat Sales Deal, kasus administrasi, dan rencana penagihan draft dalam satu transaksi. Piutang berjalan dari tagihan yang diterbitkan; nilai deal tidak langsung dianggap utang jatuh tempo.
5. UI berupa ruang kerja tabel yang rapi dengan detail drawer, tindakan yang jelas, light/dark/system, dan feedback untuk semua aksi serta kegagalan.
6. Hosting awal yang diusulkan: React/Vite + API Hono pada Cloudflare Workers Static Assets + Hyperdrive + PostgreSQL 16 existing. Pilihan ini perlu lolos uji konektivitas dan batas CPU sebelum ditetapkan untuk produksi. Vercel Pro adalah alternatif berbayar; Vercel Hobby bukan pilihan produksi CRM bisnis karena dibatasi untuk penggunaan personal nonkomersial. [Ketentuan Vercel](https://vercel.com/docs/plans/hobby).

7. Login User `/login` dan Login Admin `/admin/login` memakai satu identitas dengan hak berbeda, username/password utama, email opsional dan MFA admin. Admin Dokumen `/deal-admin` terpisah dari console sistem `/admin`.
8. Seluruh aksi aplikasi memiliki log actor/result; semua business setting dikelola Configuration typed/versioned. Credential tidak tampil di log atau Configuration; detail ada pada ADMINISTRATION.

## Dasar dan batas bukti

- **Kebutuhan terkonfirmasi:** perintah pengguna, PostgreSQL 16 shared, opsi hosting gratis, arah flow, sumber Excel, dan cakupan pengalaman UI.
- **Bukti sumber:** kolom, formula, nilai kategori, cache formula, dan catatan proses pada Excel. Catatan/instruksi dalam workbook dibaca sebagai dokumentasi proses lama, bukan instruksi untuk agent atau izin mengubah sistem.
- **Usulan desain:** role, aturan transisi, kalender kerja, struktur tagihan, stack, dan target performa pada dokumen ini. Bagian yang belum terkonfirmasi ditandai sebagai asumsi atau keputusan terbuka.
- PostgreSQL existing sudah terhubung dan diuji dalam schema terisolasi. Kuota hosting belum divalidasi; angka baris sumber bukan jumlah final hasil impor.
- Masing-masing file hanya berisi satu worksheet. Workbook **Outbound** dan **Database Leads Tracking** tidak ada dalam sembilan sumber; workflow keduanya dirancang dari permintaan pengguna dan referensi formula, dengan pemetaan final menunggu sumber tersebut.
- File dengan nama lain yang kebetulan ada di Downloads tidak digunakan sebagai sumber alternatif.

## Cara membaca

Baca PRD untuk menyepakati perilaku, DESIGN untuk spesifikasi antarmuka, ARCHITECTURE untuk implementasi, lalu MIGRATION sebelum impor. DELIVERY berisi daftar verifikasi agar perubahan lintas modul diuji sebagai satu alur.

UI UX Pro Max digunakan dari [repository sumber](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill), commit `56ea9cf174ed86786187daa9de0e6247cb0747e4`. Hasil pencarian ditinjau sesuai konteks CRM; pola landing page dan scroll reveal dari rekomendasi otomatis tidak diterapkan pada ruang kerja operasional. Detail keputusan ada pada DESIGN.

- [Setup hosting dan deployment v0.6](DEPLOYMENT.md)
