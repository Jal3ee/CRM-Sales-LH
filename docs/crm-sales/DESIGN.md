# Desain UI/UX — CRM Sales LH

> Pembaruan build v0.6: lihat [IMPLEMENTATION](IMPLEMENTATION.md) dan [OPERATIONS](OPERATIONS.md) serta [FIELDS-WORKFLOW](FIELDS-WORKFLOW.md) untuk perilaku nyata terbaru. Stage/intensity kini independen dan wajib; profil, meeting, proposal, handover serta minggu masuk sudah dibangun; bagian target/roadmap di bawah tidak menyatakan semuanya telah diimplementasikan.

Versi 1.2 · 18 Oktober 2026 · Spesifikasi antarmuka web, belum implementasi atau uji pengguna.

> Keputusan build 1.2: role final QL/CL/BD/Lead/Admin/Analyst/Manager; seluruh file memakai Google Drive. Login aktif username/password. Status implementasi v0.1, runtime Node, schema crm_lh dan pekerjaan lanjutan ada pada [IMPLEMENTATION](IMPLEMENTATION.md); target lama tidak menyatakan seluruhnya sudah dibangun.

## 1. Arah pengalaman

CRM adalah alat kerja harian: pengguna membuka aplikasi untuk mengetahui pekerjaan berikutnya, membaca konteks klien, dan menyelesaikan satu tindakan dengan cepat. Identitas visual memakai tipografi yang tenang, permukaan netral sedikit hangat, aksen hijau hutan, garis halus, dan kepadatan tabel yang terkontrol. Data, status, dan tindakan memiliki hierarki yang lebih kuat daripada dekorasi.

Hindari gradient besar, kaca transparan di seluruh dashboard, judul promosi, kartu KPI berlebihan, emoji untuk navigasi, angka animasi yang terus berjalan, serta animasi masuk berurutan untuk setiap baris. Nama tampilan sementara adalah **CRM Sales LH**; logo resmi dan warna brand final belum diberikan.

Panduan [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/56ea9cf174ed86786187daa9de0e6247cb0747e4/.claude/skills/ui-ux-pro-max/SKILL.md) digunakan dengan query desain `sales CRM enterprise dashboard`, lalu diperiksa dengan query produk `CRM`, UX `error summary validation`, dan `dragging movements`. Hasil produk sesuai: flat/minimal untuk CRM dan micro-interaction. Rekomendasi landing page/video otomatis tidak relevan untuk aplikasi internal, sehingga diganti dengan workspace tabel dan detail. Scroll reveal tidak dipakai pada data operasional. Warna hijau dan single-family typography di bawah adalah keputusan khusus produk, bukan hasil generator yang diterapkan mentah.

## 2. Prinsip interaksi

1. Satu primary action per halaman. Tindakan lanjutan ada pada toolbar, row menu, atau detail.
2. Tampilkan konteks saat berpindah: company, lead code, opportunity code, proyek dan owner tetap terlihat.
3. Reuse data: memilih lead mengisi identitas; pengguna hanya mengisi informasi proyek yang baru.
4. Saved view, search/filter/sort dan record yang terbuka memiliki URL. Back mengembalikan filter dan posisi scroll.
5. Drawer untuk melihat atau mengedit singkat; halaman detail untuk kerja panjang. Drawer bisa dibuka sebagai halaman penuh.
6. Success mengikuti commit server. Error menjelaskan penyebab yang bisa ditindaklanjuti dan mempertahankan input.
7. Warna selalu ditemani label/ikon; hover selalu mempunyai padanan focus dan tap.

## 3. Struktur navigasi

```text
CRM Sales LH
  Beranda
  Akuisisi
    All Leads
    Outbound
  Pipeline
    Potential
    Leads Tracking
  Kolaborasi
    Ideation
    Business Development
    Request Documents
  Deal & Keuangan
    Sales Deal
    Admin Dokumen
    Piutang                 [sesuai permission]
  Laporan
  Pengaturan               [sesuai permission]
    Preferensi pribadi
  Admin Console            [admin.access + MFA]
    Users & Teams / Roles / Configuration / Activity Logs / Operations

Topbar: breadcrumb · pencarian global · tambah · notifikasi · profil/theme
```

Sidebar desktop 232 px, dapat diciutkan menjadi rail 64 px dengan tooltip/focus label. Modul yang tidak boleh diakses disembunyikan; deep link tetap diperiksa server. Grup menu dapat diciutkan dan keadaan tersimpan personal.

Pencarian global mencakup kode, nama perusahaan, kontak dan judul proyek sesuai permission. Hasil dikelompokkan, maksimal 5 per tipe sebelum “Lihat semua”. Keyboard `Ctrl/Cmd+K`; shortcut tidak aktif ketika sedang mengetik field. Jangan mengungkap nilai keuangan pada search suggestion user non-Finance.

## 4. Tata letak dan responsivitas

| Viewport | Struktur | Perilaku |
| --- | --- | --- |
| 1440–1920 | Sidebar + full-width workspace, gutter 32 | Tabel utama dan detail drawer 520–640 px; content ringkasan dibatasi agar tetap terbaca |
| 1024–1439 | Sidebar opsional rail, gutter 24 | Kolom prioritas; drawer maksimal 60% viewport |
| 768–1023 | Rail/menu, gutter 20 | Detail overlay; filter panel; toolbar dapat wrap |
| 375–767 | Header compact, menu sheet, gutter 16 | Daftar ringkas pengganti tabel lebar, detail full-screen, filter bottom sheet |
| 320–374 | Fallback reflow, gutter 12 | Tombol wrap/stack, teks tetap terbaca; tidak memaksa desktop table |

Mobile menampilkan Company/Project, stage/outcome, owner, next action dan due date. Field sekunder dibuka dari detail. Kolom keuangan penting tetap tersedia pada detail/list finansial. Tidak ada horizontal scroll pada body; mode tabel lanjut boleh memiliki region scroll berlabel, dengan identitas sticky dan alternatif compact list.

UI harus tetap berfungsi pada zoom 200%, reflow 400%, nama panjang, teks Bahasa Indonesia, orientasi landscape, dan keyboard mobile terbuka. Sticky header/footer menyisakan ruang agar konten dan focused control tidak tertutup.

## 5. Design tokens

### 5.1 Warna semantik

| Token | Light | Dark | Pemakaian |
| --- | --- | --- | --- |
| `canvas` | `#F6F7F5` | `#111714` | Latar workspace |
| `surface` | `#FFFFFF` | `#19221D` | Tabel, panel, form |
| `surface-elevated` | `#FFFFFF` | `#202C24` | Drawer, menu, dialog |
| `surface-inset` | `#EEF2EF` | `#141C17` | Group field, secondary region |
| `text` | `#18231E` | `#EDF3EE` | Teks utama |
| `text-muted` | `#526159` | `#ACBCAF` | Metadata tetap terbaca |
| `border` | `#CBD4CD` | `#34473B` | Divider dekoratif |
| `control-border` | `#7B8B80` | `#718678` | Batas input/control yang membutuhkan kontras |
| `brand` | `#176B52` | `#8CD8B5` | Primary action |
| `on-brand` | `#FFFFFF` | `#102519` | Teks di primary action |
| `brand-hover` | `#10563F` | `#AFE7CA` | Hover primary action |
| `selected-surface` | `#E4F2EA` | `#243F30` | Navigasi/row selected |
| `selected-text` | `#15583F` | `#BCEBCD` | Selected label |
| `focus` | `#225AA4` | `#A7CAFF` | Focus ring 2 px + offset 2 px |
| `success-text / bg` | `#186245 / #E7F4EC` | `#A8E2BC / #1C3827` | Completed, won |
| `warning-text / bg` | `#895000 / #FFF2D8` | `#F5D18F / #3C301A` | Due soon, incomplete |
| `danger-text / bg` | `#B42332 / #FCEAEC` | `#FFB2BA / #40232A` | Error, overdue |
| `info-text / bg` | `#225AA4 / #E9F1FE` | `#B9D5FF / #20334D` | Informasi/status netral khusus |

`border` hanya divider dekoratif dan tidak dijadikan satu-satunya penanda batas control. `control-border`, focus dan meaningful icon harus memenuhi rasio minimal 3:1 pada surface terkait. Normal text minimal 4,5:1; disabled tetap diberi semantik dan penjelasan jika perlu. Tabel tidak memakai teks abu tipis untuk informasi penting.

Mode `light / dark / system` ada di profil. Default mengikuti system sebelum preference tersimpan. Terapkan theme sebelum paint untuk mencegah flash, simpan preferensi per user dan fallback lokal tanpa menyimpan data CRM. SVG/chart mengambil semantic tokens; dark mode didesain sendiri, tanpa filter invert.

### 5.2 Tipografi, spacing dan bentuk

- Font usulan: **Source Sans 3 variable** untuk heading/body, system sans-serif fallback. Self-host WOFF2 bila lisensi dan asset sudah disiapkan. Jangan mewajibkan koneksi Google Fonts agar form terbaca.
- Heading halaman 28/34, section 20/28, body 16/24, tabel desktop 14/20, label 14/20 medium, metadata 12/18. Input mobile minimal 16 px. Angka memakai tabular numerals.
- Spacing: 4, 8, 12, 16, 20, 24, 32, 40, 48 px. Field group 24; label–input 6–8; input–helper 6; page section 32.
- Radius: input/button 8, menu 10, panel/dialog 12, badge 6. Pill hanya untuk filter yang removable atau status yang memang pendek.
- Button/form control default tinggi 40 px desktop dan 44 px touch; compact table action boleh 32 px dengan area klik yang jelas, minimal WCAG 24×24 CSS px dan target produk touch 44×44.
- Table row default 52 px, compact opsional 44 px. Header sticky 40–44 px. Nilai uang rata kanan dan tetap mudah disalin; notes tidak membuat seluruh tabel menjadi paragraf panjang.
- Ikon Lucide outline, 18–20 px stroke konsisten. Icon-only action mempunyai accessible name. Ikon di sebelah label dekoratif `aria-hidden`.
- Shadow hanya untuk overlay: 0 12px 32px rgba hitam 10–20% sesuai theme; tabel memakai border, bukan shadow berlapis.
- Layer: base 0, sticky 10, dropdown 30, drawer 40, modal 50, toast 60, tooltip 70. Overlay tidak melompat di atas modal aktif tanpa alasan.

## 6. Shell dan beranda

```text
┌───────────────┬─────────────────────────────────────────────────────────────┐
│ CRM Sales LH  │ Beranda         Cari perusahaan / proyek…   +   Bell  User │
│               ├─────────────────────────────────────────────────────────────┤
│ Beranda       │ Pekerjaan hari ini                    Tim saya   18 Okt    │
│ All Leads     │ 12 tindak lanjut   4 dokumen menunggu   3 jatuh tempo       │
│ Outbound      ├─────────────────────────────────────┬───────────────────────┤
│ Potential     │ Perlu ditindaklanjuti                │ Aktivitas tim         │
│ Tracking      │ Company   Project   Due   Next action│ Handover, request…    │
│ Ideation      │ ...                                 │                       │
│ BD            ├─────────────────────────────────────┴───────────────────────┤
│ Dokumen       │ Pipeline aktif        [ringkasan chart kecil + tabel]      │
│ Sales Deal    │ Nilai diketahui / opportunity tanpa budget dipisahkan      │
│ Admin         │                                                            │
│ Piutang       │                                                            │
└───────────────┴─────────────────────────────────────────────────────────────┘
```

Angka wireframe adalah contoh sintetis, bukan hasil perhitungan workbook. Beranda mengutamakan work queue. Maksimal 3–4 ringkasan relevan role, tanpa kartu pengisi ruang. Tanggal dan timezone workspace terlihat pada laporan/aging; relative time punya tooltip tanggal lengkap.

## 7. Spesifikasi halaman

| Route / halaman | Konten utama | Primary action | Detail/secondary |
| --- | --- | --- | --- |
| `/login` | Email/password, bantuan; Google opsional | Masuk | Aktivasi/reset, gagal login, cooldown, sesi habis |
| `/admin/login` | Login Admin + MFA/step-up | Masuk sebagai admin | Enrollment/recovery, akses ditolak, sesi elevated habis |
| `/admin/*` | Overview, Users/Teams, Roles, Configuration, Activity Logs, Operations | Kontekstual sesuai permission | Detail dan state pada ADMINISTRATION |
| `/leads` | Table/list All Leads, saved view/filter | Tambah lead | Promote, assign, ideation/BD, archive, duplicate review |
| `/outbound` | Prospect queue, campaign, attempt, next action | Tambah prospect | Masukkan ke All Leads; hasil approach |
| `/potential` | Opportunity table/board, stage, temperature, value, next action | Buat Potential | Won, handover, tracking, request dokumen |
| `/tracking` | Hari ini/terlambat/mendatang, activity form | Catat aktivitas | Optional stage change dan follow-up berikutnya |
| `/ideation` | Brief, ide status, assignee, target, deck version | Buat ideation | Review/deliver, hubungkan Potential |
| `/bd` | Kontak, organisasi, kategori, channel, action/status | Tambah aktivitas BD | Hubungkan Potential, next follow-up |
| `/documents` | Queue by SLA/owner/status/type | Request dokumen | Review, revision, hasil, lampiran |
| `/deals` | Deal value/date, produk, lokasi, planting date, kelengkapan | Buka Potential untuk deal baru | Detail dan amendment; bukan tambah won tanpa asal |
| `/deal-admin` | Required checklist, owner, due, progress | Buka kasus prioritas | Mark not applicable, attachment, request related |
| `/receivables` | Current/overdue buckets, invoice, balance, next action | Buat tagihan dari billing draft | Payment verify, allocation, reversal |
| `/reports` | Filter periode/owner/source/product; tabel dan chart | Terapkan filter | Drilldown dan export sesuai hak |
| `/notifications` | Inbox read/unread, category, deep link | Buka pekerjaan | Mark read; settings kategori |
| `/settings/*` | Preferensi pribadi: theme, density, notifikasi | Simpan preferensi | Setting bersama melalui `/admin/configuration` |

Deep link detail `/leads/:id`, `/potential/:id`, `/documents/:id`, `/deals/:id`, `/receivables/invoices/:id` tersedia. Detail drawer memakai search param `?record=id` atau nested route yang mempertahankan URL asal. Refresh/deep link tetap merender halaman yang benar.

### 7.1 All Leads dan Potential

```text
Potential                                      [ + Buat Potential ]
Peluang aktif dan tindak lanjut tim
[Semua] [Milik saya] [Perlu follow-up]            Table | Board
[Cari…] [Owner] [Stage] [Produk] [Periode]        Kolom   Simpan view
───────────────────────────────────────────────────────────────────
Company / Proyek     Stage       Budget       Next action      Owner
PT Contoh / Q4       Proposal    Rp75.000.000  Besok, diskusi    RA
PT Contoh / 2027     Pre-meeting Belum diisi   Belum ada aksi    DN
───────────────────────────────────────────────────────────────────
Menampilkan 1–50 dari n hasil                         Sebelum Berikut

Detail drawer:
Company · OPP-…    Judul proyek                              Open full
[Proposal] [Warm] [Open]                   Owner · version / saved
Ringkasan | Aktivitas | Kolaborasi | Dokumen | Riwayat
BANT summary + next action
[Catat aktivitas] [Request dokumen] [menu tindakan]
```

- Company name link bukan seluruh row yang mempunyai nested clickable action. Klik area row non-control boleh membuka drawer; keyboard mempunyai link eksplisit.
- Multi-select toolbar muncul setelah checkbox dipilih dan menyatakan cakupan “50 pada halaman ini”. Pilihan seluruh hasil harus aksi terpisah dengan jumlah eksplisit. Bulk won, bulk payment dan bulk hard delete tidak tersedia.
- Board card memuat proyek, perusahaan, owner, next action, budget; move stage tersedia dari menu selain drag. Tombol won membuka review, tidak diselesaikan hanya dengan drag ke kolom akhir.
- Form Potential dimulai dengan combobox All Leads; helper “Data perusahaan berasal dari All Leads”. Setelah pilihan, summary identitas terbaca dan link edit master. Quick-create lead membuka subflow tanpa membuang draft opportunity.
- Identitas disabled bukan sekadar abu: tampil sebagai summary/read-only dengan “Ubah di All Leads”. Jika user punya izin, tautan edit tersedia.

### 7.2 Tracking

Pada work queue, “Selesai” berarti activity tersimpan dan task ditutup; tidak otomatis menutup opportunity. Form: jenis, waktu aktivitas, hasil, next action/date, perubahan stage opsional. Checklist “Perbarui stage” membuka field tambahan dan alasan/gate terkait. Setelah berhasil, queue menyusut bila filter sudah tidak cocok dan toast menyediakan “Buka aktivitas”; fokus kembali ke row terdekat.

### 7.3 Ideation / BD → Potential

Drawer “Jadikan Potential” menampilkan lead, project brief, related opportunities. Default menawarkan hubungan existing bila ada kandidat; pengguna memilih secara sadar. Preview menjelaskan data yang akan dipakai. Sukses menampilkan kode opportunity yang dapat dibuka, sementara work item tetap ada pada modul asal.

### 7.4 Dokumen

```text
Request Documents                            [ + Request dokumen ]
[Saya tangani] [Menunggu klien] [Melewati SLA]      Owner · Type
Subject / Company   Type       Status       Target      Assignee
MoU / PT Contoh     Revisi     In review    20 Okt      Admin A

Detail: brief + lampiran awal | proses + SLA | hasil dan versi
Timeline: requested → drafted → review → revision → completed
Footer: [Simpan draft]                  [Kirim untuk review / Selesaikan]
```

Status menunggu menampilkan siapa yang ditunggu dan next action. Due label menjelaskan “2 hari kerja tersisa” atau “Tanpa SLA”, bukan angka tanpa satuan. Preview file hanya untuk MIME yang diizinkan; file lainnya download attachment melalui pemeriksaan izin. Tautan lama yang belum diekstrak diberi “Arsip legacy” beserta status verifikasi.

### 7.5 Won review dan Admin

Won memakai dialog lebar atau halaman review dengan 3 bagian: kesepakatan, bukti/pengecualian, dan dampak. Ringkasan dampak menyebut deal, admin case, billing draft yang akan dibuat. Primary action “Ajukan deal” atau “Setujui & buat deal” mengikuti permission. Tombol disabled mempunyai penjelasan kondisi kurang; kegagalan validasi tetap menampilkan field error.

Admin menampilkan checklist per kelompok dengan Required/Optional/Not applicable. Status dokumen, bukti file dan payment verified dibedakan label. Progress memperlihatkan numerator/denominator, misalnya “5 dari 7 dokumen wajib”, sehingga pengguna memahami angka.

### 7.6 Piutang

Tabel memuat Invoice/Deal, gross, settled cash, withholding, outstanding, due date, aging dan next action. Detail mempunyai tab Termin, Pembayaran, Dokumen, Riwayat. Estimated payment ditampilkan di collection section dan tidak mengubah aging contractual.

Flow pembayaran: masukkan tanggal/referensi/amount → pilih alokasi → ringkasan totals dan sisa unallocated → unggah bukti → Finance verify. Tombol “Verifikasi pembayaran” memakai review eksplisit. Status pending selalu jelas; jika request timeout, cek hasil lewat reference/idempotency sebelum menawarkan retry. Reversal membutuhkan alasan dan preview dampak saldo.

## 8. Component contract

| Komponen | State/perilaku wajib |
| --- | --- |
| Button | default, hover, focus-visible, pressed, disabled, loading; width label stabil; action async mencegah double-submit |
| Input/select/date/money | label selalu terlihat, helper, required, invalid, read-only, disabled dengan alasan, loading options, no results; nilai uang typed decimal |
| Combobox | keyboard arrows/Enter/Escape, search debounce 250 ms, cancelled stale request, selected ID tersembunyi dari edit nama; clear meminta validasi relasi |
| Table | skeleton, data, empty, no search result, partial failure, refreshing, pagination, selection, sticky header; sort/filter server |
| Board | pending move, confirmed, rollback; single pointer menu dan keyboard alternative; empty column tetap punya label |
| Drawer/dialog | heading dan description, focus trap, Escape close, restore focus; unsaved guard; background inert; satu overlay utama |
| Badge | text + optional semantic icon; wrap atau disclosure untuk label panjang; bukan label terpotong permanen |
| Toast | success 4–6 detik, info 6–8; error penting persistent sampai dismissed; action dapat diakses; pause timer saat hover/focus |
| Alert/banner | isu persisten seperti offline/permission/quota; tindakan jelas; tidak menghilang karena timer |
| File upload | queued, validating, uploading dengan actual byte progress, uploaded, failed, cancel, retry; jangan memakai fake percentage |
| Notification | unread/read, loading, empty, failed, inaccessible target; badge count diumumkan dengan konteks, bukan terus membacakan seluruh inbox |
| Audit timeline | actor, timestamp lengkap, before/after summary yang aman, alasan, source; imported history dibedakan dari server event |

## 9. Feedback dan error state

Semua operasi async minimal mempunyai `idle → pending → success | failure`. Form panjang menambahkan dirty/validating/conflict. List yang sedang refresh mempertahankan data lama dengan indikator dan waktu pembaruan, tanpa menampilkannya sebagai hasil baru.

| Keadaan | Tampilan dan copy contoh | Recovery |
| --- | --- | --- |
| Initial load | Skeleton sesuai bentuk konten; `aria-busy` | Jika gagal, error panel dan Coba lagi |
| Short wait | Pending langsung pada control, spinner sesudah ±150 ms agar tidak flicker | Boleh cancel jika aksi mendukung |
| Long wait >8 detik | “Masih memproses. Kamu bisa tetap membuka pekerjaan lain.” | Tampilkan job/status ID; jangan menganggap gagal/sukses |
| Save success | Check kecil + “Perubahan tersimpan” dan timestamp | Buka histori bila diperlukan |
| Promotion success | “Potential OPP-… berhasil dibuat” | Buka Potential |
| Activity complete | Check 180–240 ms lalu queue update | Buka aktivitas; tanpa confetti |
| Empty first use | “Belum ada lead. Tambahkan lead pertama.” | CTA Tambah lead/import sesuai izin |
| No filter result | “Tidak ada hasil dengan filter ini.” | Reset filter; data asal tidak dinyatakan kosong |
| Field validation 422 | “Isi tanggal jatuh tempo.” di field + linked summary | Fokus summary setelah submit; data input tetap ada |
| Duplicate suspect | “Ada perusahaan dengan nama serupa.” | Bandingkan dan pilih existing / buat berbeda dengan alasan |
| Concurrent edit 409 | “Data diperbarui oleh anggota tim lain.” | Tampilkan versi baru dan draft lokal; pilih reapply per field |
| Offline | Banner “Koneksi terputus. Perubahan belum tersimpan.” | Retry setelah online; draft hanya in-memory pada MVP |
| Network timeout | “Hasil penyimpanan belum terkonfirmasi.” | Query status command sebelum retry untuk mutasi penting |
| Session expired 401 | “Sesi berakhir. Masuk kembali untuk melanjutkan.” | Login lalu kembali ke route; jangan simpan PII permanen di browser |
| Forbidden 403 | “Kamu tidak memiliki akses ke pekerjaan ini.” | Kembali/Hubungi admin; tanpa data sensitif |
| Not found 404 | “Data tidak ditemukan atau sudah tidak tersedia.” | Kembali ke daftar; jangan bocorkan keberadaan record tanpa izin |
| Rate limit 429 | “Terlalu banyak permintaan. Coba lagi dalam …” | Ikuti Retry-After bila tersedia; batasi retry |
| Server error 500 | “Perubahan belum dapat disimpan.” + support/request code | Coba lagi atau salin kode; detail stack tidak ditampilkan |
| Service/DB unavailable 503 | “Layanan sedang tidak tersedia.” | Retry dengan backoff; tampilkan last successful read bila aman |
| Free quota exhausted | Pesan layanan tidak tersedia, bukan form invalid | Banner operasional; jangan loop refresh |
| Import partial | Accepted/rejected/review totals dan rows | Unduh laporan aman; perbaiki dan re-run subset |
| Upload invalid/fail | Nama file, sebab spesifik, ukuran/format allowed | Ganti file/retry; jangan hilangkan hasil upload lain |
| Empty configuration | “Belum ada aturan SLA untuk tipe ini.” | Link pengaturan sesuai izin; tampilkan tanpa SLA |
| Destructive action | Dialog menyebut record dan dampak nyata | Cancel jelas; alasan untuk archive/reversal/cancel |
| Reopen blocked setelah won | “Opportunity ini sudah menjadi deal.” | Buka amendment/cancel review; jika ada tagihan/payment wajib Finance review; tidak memberi undo palsu |

Draft tidak disimpan di localStorage pada MVP karena data sensitif. Navigasi meninggalkan form dirty meminta pilihan Lanjut mengedit/Buang perubahan; browser unload memakai prompt bawaan bila tersedia. Login ulang membuka form awal dengan informasi draft yang mungkin hilang secara jujur; fitur encrypted recovery dapat ditambahkan kemudian.

Notifikasi out-of-scope tidak lagi menampilkan payload lama setelah akses dicabut. Halaman error memakai shell ringan, copy ringkas dan request code; ilustrasi dekoratif opsional dan tidak menggantikan tindakan recovery.

## 10. Motion specification

| Token / interaksi | Durasi | Bentuk | Tujuan |
| --- | ---: | --- | --- |
| `feedback-fast` hover/press | 100–120 ms | color/opacity | Respons langsung |
| `control` toggle/filter/badge | 140–180 ms | opacity/transform ≤4 px | Menegaskan perubahan lokal |
| `overlay-enter` drawer/dialog | 220–260 ms | translate ≤16 px + opacity, ease-out | Asal dan ruang kerja baru jelas |
| `overlay-exit` | 140–170 ms | opacity + pendekatan ke asal | Keluar terasa cepat |
| `status-confirm` | 180–240 ms | check stroke/opacity | Selesai setelah server commit |
| `board-move` | 180–220 ms | transform | Menjaga kontinuitas perpindahan |
| `page` route | 100–160 ms | opacity content area saja | Shell tetap stabil; navigasi tidak ditahan |
| `skeleton` | 1.400 ms loop halus | opacity rendah | Loading; tidak blink/flash |

Easing usulan enter `cubic-bezier(.2,.8,.2,1)`, exit `cubic-bezier(.4,0,1,1)`. Animasi dapat diinterupsi; request baru membatalkan transisi visual lama. Gunakan CSS lebih dahulu; motion library hanya untuk spatial continuity yang sulit. Tidak memerlukan GSAP untuk CRM ini.

`prefers-reduced-motion: reduce` menonaktifkan slide, shimmer, stroke drawing dan scroll animation. State akhir, focus, progress text, dan aria-live tetap bekerja. Animasi tidak memblokir klik/keyboard dan tidak menunda validasi. Jangan animate height/width layout seluruh tabel atau angka keuangan saat saldo berubah.

## 11. Aksesibilitas dan informasi data

- Gunakan native semantic table/form/button; heading berurutan, skip link, label eksplisit, error `aria-describedby`, summary fokus setelah submit gagal.
- Minimum WCAG 2.2 AA sebagai target. Focus ring terlihat dan tidak tertutup sticky UI; test keyboard, screen reader dan high contrast.
- Status update sukses memakai satu polite live region; error mendesak assertive seperlunya. Sorting/filter hasil tidak memindahkan fokus secara mendadak.
- Date picker menerima ketik tanggal, mendukung keyboard, dan menampilkan locale `id-ID`. Format tampilan `18 Okt 2026`; input parsing tidak menebak ambigu tanpa feedback.
- Money display `Rp75.000.000` atau `Rp75.000.000,50` sesuai currency precision; detail tetap bisa menyalin nilai lengkap. Blank ditampilkan “Belum diisi”; nol hanya jika data memang 0.
- Chart sedikit dan berguna: pipeline bar, trend won, AR aging; tooltip, legend berlabel dan tabel alternatif tersedia. Jangan memakai doughnut untuk banyak kategori atau mengandalkan merah/hijau saja.
- Sort indikator menggunakan `aria-sort`; jumlah hasil dibaca lengkap. Label panjang boleh wrap/disclose; title HTML saja tidak cukup untuk akses touch.

## 12. Handoff dan pemeriksaan kualitas

Implementasi perlu menghasilkan shared components dan token, bukan styling per halaman yang terpisah. Storybook atau route internal dev dapat memuat seluruh state pada tabel feedback di atas, menggunakan fixture sintetis tanpa data kontak nyata.

Checklist sebelum UI dirilis: 375/768/1024/1440 px dan 320 fallback; kedua theme + system; keyboard-only; reduced motion; zoom/reflow; long names dan empty/missing values; validasi multi-field; upload fail; conflict dua user; offline/timeouts; 401/403/404/429/500/503; error boundary; serta routing refresh/deep link. Audit visual harus memeriksa alignment, action hierarchy, reading contrast dan stabilitas layout. Pengukuran warna statis bukan bukti bahwa UI yang belum dibangun sudah lulus aksesibilitas.

## 13. Console admin

[ADMINISTRATION](ADMINISTRATION.md) menambahkan dua portal login, activation/reset, MFA/enrollment/recovery, Configuration grouped/searchable dengan diff/publish/revert, dan Activity Logs dengan filter/detail drawer. Seluruh layar memakai theme, motion, pending/error/conflict dan focus contract yang sama. Success baru ditampilkan setelah server mengonfirmasi.


## Formulir satu permukaan v0.6

Formulir berada pada satu kartu/modal; seluruh field memakai satu CSS grid 12 kolom, tanpa kartu berlapis per kelompok. Lebar field mengikuti isinya: nama perusahaan 8 kolom dan PIC internal 4 kolom, industri/skala 6+6, alamat/kota 8+4, sumber/channel/discovery 4+4+4, kontak 4+4+4, tindak lanjut/tanggal 8+4 dan catatan selebar formulir. Potential mempertahankan tab identitas, BANT dan pipeline; Stage/Intensity wajib dan berdampingan. Header dan tombol aksi tetap terlihat ketika field digulir. Pada ponsel susunan menjadi 1 atau 2 kolom sesuai panjang kontrol, tanpa mengubah urutan baca dan fokus.

[UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/56ea9cf174ed86786187daa9de0e6247cb0747e4/.claude/skills/ui-ux-pro-max/SKILL.md) dibaca ulang dari commit yang sama. Pencarian eksplisit `form controlled input accessibility --stack react` mengembalikan controlled components dan label form; `consistent spacing responsive layout --domain ux` mengembalikan touch spacing, text reflow dan skala tipografi. Pencarian grouping tidak memberi aturan layout khusus, sehingga proporsi 12 kolom adalah keputusan desain produk berdasarkan permintaan pengguna, bukan klaim hasil generator. Warna dan font existing dipertahankan. Review dilakukan pada desktop 1440px, ponsel 375/390px dan landscape 844px; light/dark serta reduced motion tetap memakai token dan aturan existing.

Laporan memakai komponen metrik dan kartu modul tersendiri, tanpa selector dashboard yang bertabrakan. Seluruh dialog konfirmasi dari provider bersama memakai header ringkas dan dua aksi terpisah: kembali di kiri, konfirmasi di kanan. Overlay bertumpuk meredupkan formulir dan Escape menutup dialog paling atas tanpa menghapus input. Sidebar desktop memakai panah hide/show, menyimpan preferensi lokal dan mengembalikan fokus keyboard.
