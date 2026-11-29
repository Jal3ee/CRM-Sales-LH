# PRD — CRM Sales LH

> Pembaruan build v0.4: lihat [IMPLEMENTATION](IMPLEMENTATION.md) dan [OPERATIONS](OPERATIONS.md) serta [FIELDS-WORKFLOW](FIELDS-WORKFLOW.md) untuk perilaku nyata terbaru. Stage/intensity kini independen dan wajib; profil, meeting, proposal, handover serta minggu masuk sudah dibangun; bagian target/roadmap di bawah tidak menyatakan semuanya telah diimplementasikan.

Versi 1.2 · 18 Oktober 2026 · Status: spesifikasi berdasarkan sumber existing dan tambahan administrasi.

## 1. Hasil yang ingin dicapai

Tim dapat mengelola lead sampai deal, dokumen, dan pembayaran tanpa menyalin data antar spreadsheet. Setiap perusahaan dan opportunity mempunyai identitas tetap, owner, tindakan berikutnya, dan histori yang dapat ditelusuri. Perubahan pada satu ruang kerja terlihat pada ruang kerja lain melalui data yang sama.

Masalah yang harus diselesaikan: lookup berdasarkan nama, ID berbasis nomor baris, data pembayaran yang berisiko bergeser ketika Sales Deal diurutkan, catatan aktivitas panjang tanpa struktur, kategori bercampur, serta pekerjaan lintas tim yang tidak mempunyai antrian dan feedback konsisten.

## 2. Bukti dari data existing

Sumber lengkap dan metode hitung ada pada [MIGRATION](MIGRATION.md). Hitungan berikut memakai kolom identitas bisnis yang terisi, termasuk hasil cache formula, serta mengecualikan baris template tanpa anchor.

| Ruang kerja | Baris ber-anchor | Bukti yang memengaruhi desain |
| --- | ---: | --- |
| All Leads | 1.116 | Company ID memakai formula nomor baris; 38 kelompok nama perusahaan berulang |
| Potential | 588 | BANT, multi-product, history, handover, intervensi, stagnant dan SLA; 13 nilai Last Status berisi gabungan status |
| Ideation | 107 | Brief, budget, status ide, deck, hasil proses |
| BD | 153 | Individu/organisasi, kategori connector, kanal kontak, action/status |
| Request Documents | 300 | Jenis dokumen dan jenis request terpisah; SLA berbasis hari kerja |
| Sales Deal | 79 | Data penanaman, nilai, upsell, monitoring, margin, CSAT |
| Admin | 79 | Nama/nilai/produk hasil lookup; checklist dokumen |
| Piutang | 55 | Skema termin, pembayaran, pajak, aging, next action |

Configuration memuat beberapa daftar vertikal yang independen: 12 rumah produk, 29 label stage lama, 50 sektor, source awal dan source Q4. Person dan Closer adalah daftar identitas existing; akun login perlu dipetakan secara eksplisit.

## 3. Cakupan dan prioritas

**Rilis inti sebelum mengganti Excel:** login user dan login admin berbasis undangan, email/password utama, MFA admin, RBAC, All Leads, Outbound, Potential, Tracking, Ideation, BD, Request Documents, Sales Deal, Admin Dokumen, Piutang, notifikasi dalam aplikasi, Configuration seluruh pengaturan, logs seluruh aksi, pencarian, impor bertahap, export CSV, dark mode dan semua state UX kritis.

**Sesudah rilis inti:** integrasi email/WhatsApp, sinkronisasi Google Calendar, e-signature, pembuatan template dokumen otomatis, portal klien, mobile app native, forecast berbobot lanjutan. Request jenis Generate pada rilis inti berarti pekerjaan membuat dokumen ditugaskan kepada PIC; tidak menjanjikan generator PDF otomatis.

Tahap implementasi boleh bertahap, tetapi Excel hanya dipensiunkan setelah seluruh jalur inti lolos UAT dan rekonsiliasi. Tidak ada pengiriman email/WhatsApp otomatis dalam cakupan awal.

## 4. Istilah dan model kerja

| Istilah | Definisi |
| --- | --- |
| Company | Entitas perusahaan/organisasi; dapat punya beberapa nama alias, kontak, dan proyek |
| Contact | Individu dengan kanal kontak; dapat terkait organisasi atau menjadi lead individu |
| Lead / All Leads | Catatan akuisisi atau hubungan awal dengan perusahaan/kontak, channel, source, owner dan tanggal masuk |
| Potential / Opportunity | Peluang proyek tertentu; banyak opportunity dapat merujuk lead/perusahaan yang sama |
| Tracking | Aktivitas, follow-up, meeting, catatan hasil, dan perubahan stage dari opportunity yang sama |
| Ideation | Pekerjaan menyusun solusi/ide/deck, terhubung ke lead dan opsional opportunity |
| BD | Pekerjaan pengembangan koneksi/kemitraan, terhubung ke lead dan opsional opportunity |
| Document Request | Permintaan pekerjaan dokumen dengan requester, assignee, due date, versi, hasil |
| Sales Deal | Kesepakatan komersial hasil opportunity won; menyimpan snapshot saat disepakati |
| Admin Case | Kelengkapan berkas untuk satu deal |
| Billing Plan / Invoice | Rencana termin dan tagihan aktual; draft belum menjadi saldo piutang |

## 5. Alur utama

```mermaid
flowchart LR
  Input[Input manual] --> Leads[All Leads]
  Outbound[Outbound] -->|buat atau hubungkan lead| Leads
  Leads -->|promosikan| Potential[Potential]
  Leads --> Ideation[Dashboard Ideation]
  Leads --> BD[Dashboard BD]
  Ideation -->|buat atau pilih opportunity| Potential
  BD -->|buat atau pilih opportunity| Potential
  Potential --> Tracking[Leads Tracking]
  Tracking -->|aktivitas dan status terkini| Potential
  Potential --> Journal[Jurnal Sani / Request Documents]
  Journal -->|status, hasil, tautan| Potential
  Potential -->|won| Deal[Sales Deal]
  Deal --> Admin[Admin]
  Deal --> Billing[Rencana termin draft]
  Billing -->|terbitkan tagihan| AR[Piutang]
  AR --> Payment[Pembayaran dan alokasi]
```

Tracking dapat dipakai selama proses pendekatan/negosiasi dan untuk follow-up setelah deal dengan link ke deal. Jika istilah “project berjalan” berarti pelaksanaan penanaman setelah won, catat aktivitas delivery terkait deal, tanpa otomatis memindahkan kembali status komersial ke open. Kebutuhan project management penuh perlu divalidasi terpisah.

## 6. Role dan akses final

Role login tepat tujuh sesuai instruksi pengguna: QL, CL, BD, Lead, Admin, Analyst, Manager. Otorisasi berlaku pada UI, API, pencarian, ekspor, file dan notifikasi.

| Role | CRM utama | Piutang / Admin Dokumen | Pengaturan / Console |
| --- | --- | --- | --- |
| QL | Ya | Tidak | Tidak |
| CL | Ya | Tidak | Tidak |
| BD | Ya | Tidak | Tidak |
| Lead | Ya | Ya | Ya + MFA |
| Admin | Ya | Ya | Tidak |
| Analyst | Ya | Ya | Ya + MFA |
| Manager | Ya | Ya | Ya + MFA |

Akun awal username Maha, role Manager. Username/password aktif; email opsional. Analyst membaca data operasional dan mempunyai akses konfigurasi sesuai console. Approval won oleh Lead/Manager. V0.1 memakai satu role per akun; multi-role/team scope adalah lanjutan. Admin adalah role operasional, bukan hak otomatis console. Finance/System Admin pada narasi proses adalah fungsi bisnis, bukan role login tambahan.

Status kode dan batas rilis ada pada [IMPLEMENTATION](IMPLEMENTATION.md). Target login/logs/settings ada pada [ADMINISTRATION](ADMINISTRATION.md).

## 7. Aturan bisnis global

| ID | Aturan |
| --- | --- |
| BR-01 | Company, lead, opportunity, deal, dokumen dan invoice memakai UUID permanen; kode tampilan berasal sequence server dan tidak berubah saat urutan tabel berubah |
| BR-02 | Perpindahan tidak menghapus lead atau history. Archive memakai alasan; record yang direferensikan finansial tidak dapat dihapus fisik dari UI |
| BR-03 | Membuat opportunity dari Potential wajib memilih lead All Leads. Jika belum ada, quick-create lead dahulu dalam aksi terpadu; data perusahaan terisi otomatis dari relasi itu |
| BR-04 | Satu lead dapat punya beberapa opportunity untuk proyek/periode berbeda. Sistem memberi peringatan kemiripan, bukan melarang seluruh proyek ulang |
| BR-05 | Satu opportunity memiliki tepat satu current stage, satu intensity wajib yang independen dari stage, dan satu outcome. Label lama yang gabungan masuk antrean review migrasi |
| BR-06 | Ideation, BD, dokumen dan tracking memiliki status kerja sendiri; menyelesaikan tugas tidak otomatis membuat opportunity won |
| BR-07 | Perubahan stage/owner/handover selalu mencatat actor, waktu server, alasan bila mundur/ditutup, versi sebelumnya dan versi baru |
| BR-08 | Won membuat tepat satu deal, satu admin case, dan satu billing plan draft per opportunity secara atomik; retry dengan kunci yang sama tidak membuat duplikat |
| BR-09 | Perubahan nama/kontak master tercermin di tampilan live; legal name, scope, produk, dan nilai pada snapshot deal/dokumen yang diterbitkan tetap mempunyai versi historis |
| BR-10 | Konfigurasi master yang sudah dipakai dinonaktifkan, bukan dihapus. Source awal dan Q4 dipertahankan sebagai versi taksonomi/alias, bukan ditimpa massal |
| BR-11 | Semua angka uang menggunakan decimal dan currency; tidak memakai floating point atau format string sebagai nilai hitung. Blank berarti belum diketahui, bukan nol |
| BR-12 | Tanggal bisnis memakai date; timestamp audit disimpan UTC dan ditampilkan menurut zona workspace. Week memakai ISO week + ISO week-year untuk data baru; week lama disimpan sebagai legacy |
| BR-13 | UI hanya menampilkan “tersimpan/selesai” setelah server commit. Pembayaran dan won tidak memakai optimistic success |
| BR-14 | Optimistic edit low-risk boleh dipakai untuk task/label dengan rollback, version check, dan penjelasan kegagalan |
| BR-15 | Aktor yang di-nonaktifkan tetap ada dalam histori; sesi dan akses berikutnya dicabut |

## 8. Kebutuhan per modul

### 8.1 All Leads — FR-01

- Tabel dengan search nama/kode/kota, filter PIC, industri, skala, source, channel, In/Out, tanggal, update status, serta saved view personal.
- Form awal: nama perusahaan atau nama kontak individu, PIC internal, source/channel, tanggal masuk. Catatan, alamat, kota dan industri bisa dilengkapi bertahap. Perusahaan saja tetap sah; kontak individu tidak dipaksa menjadi perusahaan palsu.
- Pilihan perusahaan existing dan duplicate warning berdasarkan nama normalisasi/domain/kanal kontak. Pengguna dapat memilih existing atau membuat record berbeda dengan alasan.
- Source classification menampilkan hasil aturan dan provenance; unknown tetap unknown, bukan otomatis outbound.
- Detail menampilkan semua opportunity, aktivitas BD/ideation, dokumen dan deal yang berelasi.
- Aksi: Buat Potential, Kirim ke Ideation, Kirim ke BD, tambah kontak, assign owner, archive, export sesuai permission.

**AC-01:** memilih lead di form Potential mengisi identitas tanpa mengetik ulang; mengganti urutan All Leads tidak mengubah relasi opportunity.

### 8.2 Outbound — FR-02

- Input prospect manual/import yang terhubung campaign/list, owner, perusahaan/kontak, kanal, attempt, hasil dan next follow-up.
- Status kerja usulan: `draft → ready → contacted → replied → qualified`, dengan `no_response`, `disqualified`, `archived` sebagai hasil alternatif.
- Tombol “Masukkan ke All Leads” membuat lead atau menautkan lead existing setelah pemeriksaan duplikat; data source outbound dan asal campaign ikut tersimpan.
- Prospect tetap dapat dilihat dari Outbound setelah masuk All Leads; pengiriman berulang mengembalikan link lead existing.

**AC-02:** klik dua kali/retry tidak membuat dua lead; lead outbound bisa melanjutkan seluruh jalur normal. Struktur kolom final menunggu workbook Outbound.

### 8.3 Potential — FR-03

- Table menjadi default untuk kerja cepat; board per stage menjadi view alternatif. Multi-product dibuat sebagai pilihan relasional.
- Data: lead, judul proyek/periode, owner, assigned closer, funnel group, stage, temperature, outcome, contact, budget, authority, needs, timeline, next action/due date, meetings dan handover.
- Tab detail: Ringkasan, Aktivitas/Tracking, Ideation & BD, Dokumen, Deal terkait, Riwayat.
- Status ringkas memisahkan stage, temperature dan outcome agar “Proposal Sent - Lost Deal” tetap bermakna tanpa membentuk puluhan tahap palsu.
- Action: ubah stage, tambah follow-up, assign/handover, intervensi manager, minta dokumen, buka ideation, usulkan won, lost/reject/transfer, reopen.
- Stagnant: hari sejak aktivitas bermakna terakhir; mengganti label/typo tidak me-reset indikator. Rotten/stage age dihitung terpisah dari stagnant.
- Next action kosong diperlihatkan sebagai “Belum ada tindak lanjut”, bukan aman. SLA tanpa konfigurasi atau tanggal awal diperlihatkan “Belum dapat dihitung”.

**AC-03:** dua opportunity perusahaan yang sama dapat dibedakan judul, kode, kontak, nilai, periode. Tidak ada lookup ke opportunity pertama berdasarkan nama.

### 8.4 Leads Tracking — FR-04

- Work queue berdasarkan owner, due date, overdue, stage, next action dan stale opportunity.
- Jenis aktivitas: call, WhatsApp manual, email manual, meeting, note, proposal, negotiation, delivery follow-up. Pencatatan aktivitas tidak mengirim pesan.
- Pengguna dapat mencatat hasil dan secara opsional mengubah stage dari form tracking yang sama. Satu transaksi menulis activity, stage event, dan current projection.
- Riwayat append-only; koreksi membuat revisi dengan alasan. Urutan berdasarkan event time dan ID, dengan imported historical event diberi provenance.
- Setelah penyimpanan, Potential langsung memakai status/latest meaningful activity yang sama. Tidak ada job bolak-balik yang menyalin seluruh baris.

**AC-04:** update stage dari Tracking terlihat di Potential setelah commit; permintaan lama dengan version usang mendapat 409 dan tidak menimpa update rekan.

### 8.5 Ideation dan BD — FR-05 / FR-06

**Ideation:** lead, opportunity opsional, product interest, budget range, needs/brief, assignee, tanggal permintaan, target, ide, status, feedback, versi deck, outcome. Status usulan: `not_started → in_progress → review → delivered`, ditambah `blocked`, `cancelled`. “Deck by BD” menjadi provenance pembuat deck, bukan otomatis stage sales.

**BD:** lead, kontak/organisasi, kategori Connector/Inner Circle/NGO, email/WA/IG/LinkedIn, assignee, action, tanggal follow-up, status. Status usulan: `direct_prospect → approached → discussion → proposal → qualified`, ditambah `lost`, `on_hold`.

Kedua modul bisa dimulai dari lead tanpa opportunity. Tombol “Jadikan Potential” menampilkan dua pilihan: hubungkan opportunity yang ada atau buat opportunity proyek baru. Saat opportunity sudah terhubung, perubahan master dan activity link terlihat di semua modul tanpa menggandakan company/contact.

**AC-05:** All Leads → Ideation → Potential dan All Leads → BD → Potential sama-sama mempertahankan lead ID, attachment dan histori awal.

### 8.6 Request Documents / Jurnal Sani — FR-07

- Request dapat dimulai dari Potential; setelah won tetap bisa dari Deal/Admin. Hubungan lead/company selalu terisi; opportunity atau deal ditentukan sesuai konteks.
- Jenis dokumen existing: MoU, Invoice, Vendor Docs, BAST/BAPP, Panel Admin, RAB, Revenue, CS, Piutang. Jenis yang sebenarnya pekerjaan non-dokumen tetap dapat masuk work type dengan output yang sesuai.
- Jenis pekerjaan terpisah: Request, Generate, Revisi, Review Internal/Eksternal, Pengiriman, Penandatanganan, Draft, Review lintas divisi, Tanda Tangan Digital.
- Field minimum: tipe, subjek, brief, requester, assignee/antrian, request date. Lampiran dan target mengikuti kebijakan tipe/version SLA.
- Status: `backlog → in_progress → internal_review → external_review → completed`; tersedia `waiting_client`, `revision_requested`, `cancelled`.
- Completed memerlukan hasil berupa file/tautan HTTPS valid atau alasan output non-file dan sent date. Revisi membuat versi baru, menyimpan versi lama dan tautan request asal.
- SLA memakai kalender kerja versioned; asumsi awal Senin–Jumat, zona workspace, libur dapat diatur. Besaran SLA per jenis belum terkonfirmasi dan tidak diisi dengan angka dugaan.
- Kebijakan pause saat waiting_client harus eksplisit pada SLA policy. Default usulan tidak pause sampai tim menentukan kebijakan. Perubahan kebijakan tidak mengubah hasil historis yang sudah selesai.
- Display: due date, elapsed business days, pending client, at risk, overdue, tanpa SLA. Ukuran lama `NETWORKDAYS(start,end)-1` disimpan sebagai legacy; aturan baru menetapkan cara hitung same-day/weekend secara teruji.

**AC-06:** menyelesaikan request memperbarui badge dokumen pada Potential dan notifikasi requester, tanpa membuat Sales Deal otomatis.

### 8.7 Sales Deal — FR-08

- Won review menampilkan company/legal snapshot, produk/line items, agreed value/currency, deal date, scope/skema, project location, rencana pelaksanaan, owner/QL/closer/BD, dokumen bukti dan kelengkapan yang masih kurang.
- Gate won: opportunity open, permission/approval sesuai role, client dan kontak penanggung jawab teridentifikasi, agreed value positif, deal date, produk/scope, dan bukti persetujuan atau waiver manager dengan alasan. Budget prakiraan boleh tetap unknown sebelum tahap ini.
- Tanggal penanaman boleh belum ditentukan saat deal. Ini mengakomodasi 29 dari 79 baris Sales Deal existing yang cache tanggal penanamannya kosong.
- Field lanjutan: durasi kerja sama, jumlah pohon, partisipan, monitoring, campaign/page partner, RAB, CSAT, alasan/kategori deal, upsell/konteks, intervensi, margin, bundled offering, project random, ideation activities.
- Opportunity yang sudah won tidak dibuka ulang lewat aksi reopen biasa. Sebelum invoice diterbitkan, manager dapat mengoreksi atau membatalkan deal beserta draft turunannya dengan alasan. Bila ada invoice issued/payment, cancel/amendment membutuhkan Finance dan treatment ledger. Opportunity mempertahankan histori won, sedangkan deal mempunyai status aktif/amended/cancelled; tidak dibuat deal kedua untuk opportunity yang sama. Peluang komersial baru dibuat sebagai opportunity baru yang merujuk konteks deal sebelumnya.
- Historical deal tanpa Potential boleh dimigrasikan dengan `legacy_origin` dan pengecualian tercatat; data baru wajib melalui Potential.

**AC-07:** gangguan ketika membuat admin case/billing plan membatalkan seluruh won transaction; retry menghasilkan tepat satu deal dan turunan.

### 8.8 Admin — FR-09

- Satu admin case per deal; nama/nilai/produk mengikuti link deal dengan snapshot saat dokumen diterbitkan.
- Checklist: draft MoU terkirim, MoU signed, invoicing, bukti transfer, vendor docs, quotation, BAST, misc; RAB panel, arsip, catatan internal dan respons ditangani terpisah sesuai sumber.
- Setiap item mempunyai `required/optional/not_applicable`, status, owner, target, attachment/link, catatan. “Tidak berlaku” memerlukan alasan; bukan checkbox kosong.
- Progress = jumlah item wajib yang completed / jumlah item wajib yang berlaku × 100. Jika denominator nol, tampilkan “Tidak ada dokumen wajib”; bukan 100%.
- Bukti transfer uploaded tidak sama dengan payment verified. Finance melakukan verifikasi transaksi secara terpisah.
- Menghasilkan invoice dari request dokumen hanya membentuk dokumen; menerbitkan invoice tetap membutuhkan aksi dan permission Finance.

**AC-08:** vendor docs yang dinyatakan tidak berlaku tidak mengurangi progress; mengganti sort Sales Deal tidak menggeser checklist.

### 8.9 Piutang dan pembayaran — FR-10

- Finance melengkapi rencana satu kali/multi-termin yang dibuat saat won: invoice amount, due rule/date, referensi dokumen, currency.
- Invoice draft/issued/partially_paid/paid/void dibedakan. Hanya issued yang masuk saldo piutang; expected deal cashflow dilaporkan terpisah.
- Pengecualian migrasi: saldo awal legacy yang disetujui Finance dapat masuk AR dengan origin khusus dan provenance. Saldo ini bukan invoice penagihan baru dan tidak boleh dihitung ganda bila invoice asli kemudian direkonstruksi; settlement memakai ledger saldo awal yang sama-sama diaudit.
- Dukungan beberapa pembayaran per invoice dan satu pembayaran dialokasikan ke beberapa invoice dalam currency yang sama. Unallocated cash tampil terpisah; tidak dihitung dua kali sebagai pelunasan.
- Pisahkan gross receivable, cash verified, withholding yang sudah diterima/disetujui, credit note disetujui, outstanding dan unallocated overpayment. Jenis/persentase pajak tidak dihardcode dari contoh spreadsheet.
- Outstanding = issued gross − net verified allocations − recognized withholding − approved credits. Kelebihan alokasi ditolak; kelebihan cash tetap unallocated/customer credit.
- Estimated payment date untuk collection dibedakan dari contractual due date. Aging belum dapat dihitung jika due date belum valid. Invoice sudah lunas tidak terus menjadi overdue.
- Aging as-of tanggal bisnis: belum jatuh tempo, 1–30, 31–60, 61–90, >90 hari. Jatuh tempo hari ini termasuk current; overdue mulai hari sesudahnya.
- Next action collection memiliki owner, due date dan status. “Cek mutasi” bukan paid sampai Finance verified.
- Koreksi pembayaran menggunakan reversal/void beralasan dan audit; perubahan nilai deal setelah invoice diterbitkan membutuhkan amendment/credit/debit treatment.

**AC-09:** pembayaran parsial mengurangi saldo tepat sekali; reversal memulihkan saldo; request berulang dengan idempotency key sama tidak menggandakan pembayaran.

## 9. State machine komersial

Stage usulan: `pre_meeting`, `initial_meeting`, `proposal_sent`, `negotiation`, `loi`, `cs_mou`. Funnel group `prospect/decision` disimpan terpisah karena definisi mapping tim belum dipastikan. Intensity wajib `cold/warm/hot`; unknown hanya provenance legacy; outcome `open/won/lost/rejected/transferred`.

```mermaid
stateDiagram-v2
  [*] --> Open
  Open --> Open: update stage / tracking
  Open --> Won: approved + gate won
  Open --> Lost: reason
  Open --> Rejected: reason
  Open --> Transferred: target + reason
  Lost --> Open: manager reopen + reason
  Rejected --> Open: manager reopen + reason
  Transferred --> Open: manager return + reason
  Won --> Won: deal amendment / cancellation beralasan
```

Stage dapat dilompati jika proses bisnis tidak memerlukan tahap tertentu, dengan alasan dan activity. Proposal Sent memerlukan tanggal/tautan pengiriman atau imported exception; LOI memerlukan konteks LOI. Mundur stage memerlukan alasan. Menutup lost/reject memerlukan kategori dan catatan. Temperature tidak boleh menggantikan stage.

Diagram menunjukkan outcome opportunity. Pembatalan deal adalah lifecycle deal yang terpisah dan dikecualikan dari nilai won aktif; histori conversion tetap dipertahankan. Reopen hanya berlaku untuk lost, rejected atau transferred sesuai approval.

## 10. Notifikasi dan feedback — FR-11

| Event | Penerima | Waktu | Isi/tindakan |
| --- | --- | --- | --- |
| Assignment/handover | Owner baru, owner lama terkait | Setelah commit | Record, pengirim, terima/tinjau |
| Follow-up due/overdue | Owner; manager sesuai eskalasi | Jadwal harian usulan 08.30 workspace | Due date, next action, buka task |
| Request dokumen dibuat/revisi | Assignee/antrian | Setelah commit | Brief ringkas, target, buka request |
| Dokumen completed | Requester dan owner terkait | Setelah commit | Versi hasil, buka/download dengan izin |
| SLA mendekati/lewat | Assignee; manager bila eskalasi | Saat threshold terlewati | Basis hitung dan tindakan |
| Won/approval | Manager, closer, Admin dan Finance sesuai scope | Setelah commit | Review atau deal/admin/billing draft |
| Invoice overdue/payment verified | Finance; owner ringkasan sesuai izin | Jadwal / setelah commit | Nilai sesuai izin dan tautan |
| Import selesai/gagal | Pengaju + import admin | Setelah job checkpoint | Accepted/rejected/needs review, detail |

Inbox mempunyai unread/read, filter, tautan, dan pengaturan per kategori. Assignment dan keputusan penting menjadi event persisten. Toast bersifat sementara dan tidak menggantikan inbox/task. Deduplikasi per event-recipient; perubahan izin segera membatasi isi dan link notifikasi lama.

## 11. Dashboard dan definisi metrik — FR-12

- Ringkasan default mengutamakan tindak lanjut hari ini, opportunity aktif, request menunggu, dan tagihan jatuh tempo. Setiap angka dapat dibuka ke tabel penyusunnya dengan filter yang sama.
- New leads = lead created pada rentang pilihan, dengan source dan tanggal bisnis yang jelas; bukan distinct company.
- Open pipeline = opportunity outcome open. Budget unknown dihitung sebagai jumlah opportunity terpisah, bukan Rp0.
- Won value = jumlah agreed value deal aktif berdasarkan deal date; berbeda dari cash received dan revenue akuntansi.
- Win rate periode = won / (won + lost + rejected) yang closed_at dalam periode; transferred tidak masuk denominator. Cohort conversion lead→potential memakai lead cohort dan diberi nama berbeda.
- Outstanding = invoice issued aktif ditambah saldo awal legacy yang disetujui, dikurangi settlement sah as-of; draft dan void dikecualikan. Saldo awal tidak boleh dihitung ganda dengan invoice hasil rekonstruksi. Saldo lintas currency tidak dijumlahkan tanpa kurs eksplisit.
- Document SLA rate = completed on-time / completed dengan policy dan tanggal valid pada periode sent date. Tanpa SLA ditampilkan terpisah.
- Document completion memakai kebijakan checklist kasus, bukan rata-rata angka persen Excel tanpa denominator.
- Week baru memakai ISO year-week. Laporan legacy dengan WEEKNUM lama diberi label metode berbeda.

## 12. Kebutuhan nonfungsional

| ID | Kebutuhan / target untuk diuji |
| --- | --- |
| NFR-01 | Shared PostgreSQL major version 16; schema dan credential CRM terpisah dari aplikasi lain |
| NFR-02 | Asumsi kapasitas awal: 25 user aktif, 10 concurrent, 20.000 lead, 10.000 opportunity; bukan angka pengguna yang sudah dikonfirmasi |
| NFR-03 | Target p95 API list/detail ≤1 detik, command biasa ≤1,5 detik pada koneksi DB representatif; cold start dilaporkan terpisah |
| NFR-04 | Target Web Vitals p75: LCP ≤2,5 detik, INP ≤200 ms, CLS ≤0,1; diuji pada jaringan/perangkat target |
| NFR-05 | WCAG 2.2 AA sebagai target, keyboard penuh, theme parity dan reduced motion |
| NFR-06 | Request pagination server; default 50 maksimum 100; data besar/import/export tidak memblokir UI |
| NFR-07 | TLS, secure session, MFA admin, deny-by-default RBAC, private attachment, logs seluruh aksi dengan audit mutasi atomik, input validation dan CSRF protection |
| NFR-08 | Target operasional awal RPO ≤24 jam, RTO ≤8 jam hanya setelah backup/restore tervalidasi dengan penyedia DB; free tier tidak dianggap mempunyai SLA |
| NFR-09 | Feedback setiap tindakan: idle, hover/focus/pressed, submitting, success, validation, failure, timeout, permission dan offline |
| NFR-10 | Import dapat diulang secara idempotent dan dapat dilacak ke workbook/sheet/row; raw source tidak ditimpa |
| NFR-11 | Tidak ada public registration; offboarding mencabut akses. Data sales/private tidak masuk bundle frontend atau log mentah |

## 13. Kriteria rilis dan keputusan terbuka

Rilis diterima bila seluruh AC-01 s.d. AC-09, jalur pada DELIVERY, theme/error state kritis, scope akses lintas API/file, serta rekonsiliasi keuangan berhasil. Tidak ada record rejected yang hilang dari laporan impor.

Keputusan terbuka bukan alasan menunda penyusunan desain: arti tepat QL/CL dan CSS/PAT; daftar akun/role; kebijakan won/approval; tabel SLA/hari libur; kalender bisnis dan zona tim; definisi pajak/pelunasan; batas dan konektivitas shared database; sumber Outbound/Tracking; penyimpanan lampiran existing; serta durasi retensi data. Default usulan tercatat pada DELIVERY dan harus divalidasi sebelum konfigurasi produksi.

## 14. Login, logs dan Configuration

- **FR-13 / AC-10:** Login User/Admin, email/password utama, Google opsional, undangan/aktivasi/reset, MFA admin, sesi/revocation dan perlindungan admin terakhir.
- **FR-14 / AC-11:** Semua aksi aplikasi dicatat dengan actor/context/result: auth, read/search/filter, mutasi, file/export, admin/config dan job, termasuk gagal/ditolak. Log append-only, sensitif disamarkan, event client dibedakan dari bukti server.
- **FR-15 / AC-12:** Configuration mencakup seluruh business setting: general, akses/security, master, workflow/field, SLA, dokumen, finance, notifikasi, tampilan, laporan, import, logs, integrasi dan operasi. Wajib typed schema, scope, preview diff, version/publish/revert dan audit.

Definisi lengkap, model data, route dan acceptance criteria pada [ADMINISTRATION.md](ADMINISTRATION.md) berlaku sebagai syarat rilis tambahan.
