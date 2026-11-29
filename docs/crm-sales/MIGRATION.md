# Migrasi Excel → PostgreSQL 16

> Pembaruan build v0.4: lihat [IMPLEMENTATION](IMPLEMENTATION.md) dan [OPERATIONS](OPERATIONS.md) serta [FIELDS-WORKFLOW](FIELDS-WORKFLOW.md) untuk perilaku nyata terbaru. Stage/intensity kini independen dan wajib; profil, meeting, proposal, handover serta minggu masuk sudah dibangun; bagian target/roadmap di bawah tidak menyatakan semuanya telah diimplementasikan.

Versi 1.0 · 18 Oktober 2026 · Ruang lingkup: sembilan workbook yang disebut pengguna.

## 1. Metode pemeriksaan dan batas sumber

Workbook dibaca lokal secara read-only dengan Python/openpyxl; file asli tidak disimpan ulang, direcalculate, atau diubah. Header, formula, hasil cache, isi kategori, baris dengan identitas bisnis, dan hash SHA-256 diperiksa. Sumber dianggap data, termasuk teks “How it work” atau catatan pekerjaan di sel; teks tersebut tidak memberi instruksi kepada agent untuk mengakses akun, mengeksekusi formula, atau mengubah file.

Setiap workbook hanya mempunyai satu sheet. Referensi formula ke sheet lain menunjukkan dependency pada workbook asal yang tidak ikut dalam masing-masing export. Cached value berguna untuk baseline dan kandidat relasi, tetapi bukan bukti bahwa formula akan berhasil direcalculate pada sembilan file terpisah. Tidak ditemukan error literal/cache Excel pada scan, namun dependensi yang tidak tersedia dan wrapper `__xludf.DUMMYFUNCTION` tetap memerlukan perlakuan khusus.

Outbound dan Database Leads Tracking tidak disertakan. Jangan mengganti dengan file lain dari Downloads atau mengarang kolom/riwayatnya. Struktur baru keduanya diusulkan dari flow pengguna; pemetaan final menunggu sumber dan definisi tim.

## 2. Inventaris sumber

Seluruh path sumber berada di `C:/Users/ACER/Downloads/`. Hash lengkap dan header tersedia pada [source-inventory.json](source-inventory.json). Hitungan tidak memakai max_row karena banyak formula/template berlanjut jauh di bawah data bisnis.

| ID | Workbook | Worksheet | Header / anchor | Baris ber-anchor | Nonempty termasuk template/header |
| --- | --- | --- | --- | ---: | ---: |
| S01 | CRM Sales 2026 - Configuration.xlsx | Configuration | row 1; daftar tiap kolom independen | 10 nama Person; bukan total master | 51 |
| S02 | sani's journal 2025 - 2026 - (pake ini per w35) Request Documents.xlsx | (pake ini per w35) Request Docu | row 1; B pemohon | 300 | 1.004 |
| S03 | Sales Deals - [PAKAI] Piutang 2026.xlsx | PAKAI Piutang 2026 | row 2; B company-no | 55 | 464 |
| S04 | Sales Deals - Admin 2026.xlsx | Admin 2026 | row 1; B cached company | 79 | 996 |
| S05 | Sales Deals - All Deal Client 2026.xlsx | All Deal Client 2026 | row 1; F company | 79 | 990 |
| S06 | CRM Sales 2026 - Dashboard Ideation.xlsx | Dashboard Ideation | row 1; B company | 107 | 159 |
| S07 | CRM Sales 2026 - Dashboard BD.xlsx | Dashboard BD | rows 1–2; C name atau D organization | 153 | 474 |
| S08 | CRM Sales 2026 - All Leads.xlsx | All Leads | row 1; C company | 1.116 | 2.007 |
| S09 | CRM Sales 2026 - Potential (1).xlsx | Potential | row 1; E company | 588 | 3.082 |

Anchor rows adalah kandidat, bukan jumlah final diterima. Baris tanpa anchor namun punya catatan/dokumen/payment literal wajib masuk review orphan, bukan langsung dibuang sebagai template. Formula-only rows tanpa data bisnis tidak membuat record baru. Nomor baris pertama/terakhir ber-anchor tersedia dalam JSON agar cakupan scan dapat diaudit.

## 3. Temuan yang mengubah desain migrasi

| Temuan terukur / contoh referensi | Dampak | Perlakuan |
| --- | --- | --- |
| S08 1.116 baris, 1.076 nama normalisasi berbeda; 38 kelompok nama berulang | Nama bukan key unik dan tidak semua pengulangan pasti duplikat | Candidate duplicate queue; pemisahan company/lead |
| S09 588 baris, 548 nama normalisasi berbeda; 28 kelompok nama berulang | Ada peluang/proyek berulang | Jangan collapse Potential berdasarkan company |
| Nama S09→S08: 540 cocok satu baris, 44 cocok lebih dari satu, 4 tidak cocok | Link berdasarkan nama bisa salah | Tetap validasi ID/alias; 44 + 4 review wajib; 540 adalah kandidat, bukan approval |
| 7 Potential mempunyai cache Company ID kosong | FK belum diketahui | Review; jangan membuat foreign key dari row number baru |
| 13 Last Status Potential berisi comma-separated status | Current status ambigu | Gunakan history bertanggal bila konsisten; selain itu review, simpan raw |
| 362 All Leads Source Awal kosong; 371 Data Masuk kosong | Attribution/tanggal cohort tidak lengkap | Unknown dan date null; jangan isi hari migrasi seolah tanggal akuisisi |
| 29 dari 79 Sales Deal tanpa cached tanggal penanaman | Deal dapat mendahului jadwal delivery | planting date nullable, bukan blocker won |
| 1 Sales Deal tanpa cached nilai project | Tidak boleh masuk agregat nilai seolah nol | Review finansial dan status data incomplete |
| 64 Potential mempunyai exact `CS/MoU - Deal`, sedangkan Sales Deal 79 | Daftar bukan pasangan 1:1 terjamin | Cocokkan per proyek; jangan membuat 15 deal fiktif atau mengubah status otomatis |
| S08 B2 dan S09 B2 ID berasal ROW() | Sort/delete bisa mengubah identitas formula | Freeze sebagai legacy alias + UUID canonical baru |
| S03 B1 menyebut mismatch ketika Sales Deal berubah urutan | Ada risiko historis admin/AR salah pasangan | Review linkage dan bukti finansial; semua relasi baru lewat FK |
| S04 B:D mengacu range baris Sales Deal | Kedekatan posisi bukan bukti hubungan | Bandingkan cached identity, nilai, produk dan bukti, dengan operator sign-off |
| S06 D memakai HSTACK/XLOOKUP ke Potential E/G/AA/K dan kolom berikutnya | Spill/derived values bercampur input | Simpan cache/provenance; link opportunity yang dipilih dengan benar |
| S08 N375 dan S09 AA111/AO274 memakai self-referential timestamp formula | Tanggal cache tidak selalu dapat direproduce | Preserve cached original + quality flag; timestamp sistem baru tidak di-backdate sembarangan |
| S08 ada formula klasifikasi pada L362 dan G950 selain K | Kemungkinan formula bergeser ke kolom yang berbeda | Flag sebagai suspicious; tidak memperbaiki source atau menginterpretasikan output sebagai field pasti |
| S02 SLA memakai wrapper DUMMYFUNCTION/LET/MAP dan beberapa tanggal/label gabungan | Aturan SLA lengkap tidak aman disimpulkan dari cache | Simpan legacy result; konfigurasi policy baru eksplisit |
| S03 `Kurang bayar` umumnya nilai project − sudah bayar − pajak | Pajak dan penagihan belum punya ledger rinci | Baseline balance, bukan bukti invoice/bank/tax final |

Normalisasi nama pada hitungan ini hanya trim, casefold, dan collapse whitespace; tidak menghapus PT/CV atau menggabungkan nama berdasarkan fuzzy similarity. Definisi ini penting agar angka dapat direproduksi. Detail ada pada [source-quality.json](source-quality.json).

## 4. Identitas, provenance dan deduplikasi

Setiap source row diberi identity `(source_system, workbook_hash, sheet_name, row_number)`, payload_hash, import batch, mapping version dan keputusan. Canonical UUID tidak tergantung nomor baris. Re-import file yang persis sama mengacu external key yang sama; file revisi dengan hash berbeda wajib dibandingkan terhadap legacy key + approved crosswalk, bukan dianggap seluruhnya data baru atau di-upsert berdasarkan row number.

Urutan pencocokan:

1. Approved crosswalk ke canonical UUID, jika ada.
2. Legacy Company ID/Potential ID/company-no yang tidak ambigu, lalu cek nama/proyek/tanggal sebagai bukti pendukung. ID formula lama tidak otomatis dipercaya jika duplikat/bergeser.
3. Exact normalized name + konteks proyek/tanggal/nilai/contact/source sebagai kandidat, bukan merge final.
4. Alias yang telah disetujui data owner.
5. Kandidat fuzzy hanya saran review; tidak auto-merge.

Contact email/WA tidak dianggap unik global: email kantor bisa dipakai bersama dan nomor dapat berubah. Simpan raw dan normalized, gunakan sebagai bukti, bukan satu-satunya primary key. Nomor WA menggunakan text dan format internasional bila dapat diverifikasi; leading zero tidak dihapus tanpa aturan. Jangan otomatis memperbaiki nama produk, ejaan perusahaan atau URL.

Company duplikat yang disetujui dapat merge dengan survivor ID, alias dan audit; semua FK dialihkan atomik dan dapat ditelusuri. Opportunity berbeda tetap berbeda. Person PIC lama dipetakan ke user dengan persetujuan; nama tak dikenal menjadi inactive legacy actor/reference, bukan akun login aktif.

## 5. Pemetaan S01 — Configuration

| Kolom sumber | Target | Transformasi |
| --- | --- | --- |
| A Person | users / legacy actors | Mapping nama→akun; jangan mengaktifkan otomatis |
| B In/out | acquisition classification + legacy alias | Campuran Inbound, Retensi, referral dan tahun lost perlu taxonomy terpisah |
| C Status Reject | loss/reject reason catalog | Stable code, raw label retained |
| D Rumah Produk | products catalog | 12 rumah produk; variant Sales Deal dipetakan terpisah |
| E Stage | stage / temperature / outcome aliases | 29 label gabungan dipecah; stage `Negotiaton` diberi alias ejaan, bukan mengganti raw |
| F Status Handle | handover disposition / target division | CSS/PAT disimpan sebagai label sampai arti disepakati |
| G Closer | users + closer role | Mapping eksplisit ke identity |
| H Sector | industry catalog | 50 sektor; jangan split koma dalam label |
| I Source awal | source taxonomy legacy | 16 pilihan; preserve versi |
| J Source Q4 | source taxonomy Q4 | 24 pilihan; bukan overwrite histori source awal |

## 6. Pemetaan S08 — All Leads

| Kolom | Target | Aturan |
| --- | --- | --- |
| A No | import_rows.source_number | Nomor legacy, bukan PK |
| B Company ID | external_keys.company_legacy_id | Gunakan cache sebagai alias dengan pemeriksaan keunikan |
| C Nama Perusahaan | companies.display_name + leads.company_id | Candidate duplicate resolution sebelum merge |
| D Industri | companies.industry_id | Lookup catalog/alias; unknown masuk review |
| E Skala Perusahaan | companies.scale_id | Enterprise/Mid Market/SME; preserve missing |
| F Alamat kantor | companies.address | Text; bukan sumber klasifikasi channel |
| G Know Us From | leads.discovery_note | Raw text; formula mencurigakan ditandai |
| H First Channel | leads.channel_id + raw | Normalisasi approved alias; retain first channel |
| I Kota | companies.city | Raw + normalized optional |
| J Source Awal | leads.source_id + taxonomy/version | Blank unknown; source awal tidak diganti Q4 tanpa evidence |
| K In/Out | leads.in_out + classification_origin | Cache legacy dibanding policy baru, mismatch ditandai |
| L Update | leads.update_status + legacy raw | Label seperti Diskusi/Approach; bukan current opportunity stage |
| M Catatan | leads.acquisition_notes | Preserve utuh; tidak parse sebagai command |
| N Data Masuk | leads.entered_on | Valid cached date atau null; import time field terpisah |
| O PIC | leads.owner_id / legacy actor | Mapping akun, bukan nama bebas baru |

All Leads existing hanya punya company-level fields. Kontak detail dari Potential/BD akan dihubungkan ke company/lead yang tepat, tanpa mengarang kontak untuk semua company.

## 7. Pemetaan S09 — Potential

| Kolom | Target | Aturan |
| --- | --- | --- |
| B ID Potential | external_keys.opportunity_legacy_id | Cached alias; UUID baru canonical |
| C PIC LH | opportunities.owner_id | Approved user mapping |
| D Company ID | candidate lead/company crosswalk | Check ID + name; unresolved review |
| E Nama Perusahaan | related company display | Tidak dijadikan unique key |
| F Funnel Stage | opportunities.funnel_group | Prospect/Decision/raw; mapping stage tidak dipaksakan |
| G Product Interest | opportunity_products | Split multi-product hanya berdasar known product token; normalize order, retain raw |
| H PIC Client | contacts.name | Contact within company/lead context |
| I WA | contacts.phone_raw/normalized | Text dan country normalization verified |
| J Email | contacts.email_raw/normalized | Validasi, preserve invalid raw untuk review |
| K Budget (Prakiraan) | opportunities.budget/currency + raw | Numeric/string lokal/formula cache; blank unknown |
| L Authority | opportunities.authority + contact authority | Text/BANT, jangan ubah menjadi boolean tanpa aturan |
| M Needs | opportunities.needs | Preserve multiline |
| N Timeline | opportunities.timeline_text + normalized dates if valid | Text umum tetap text |
| O Initial Meeting | meeting milestone/activity | Date valid + legacy raw |
| P Negotiation Meeting | negotiation milestone/activity | Tidak mengarang meeting body/attendee |
| Q/R Proposal Req/Sent | requested/sent milestone + related request evidence | Tidak menganggap file proposal tersedia |
| S/T LoI Req/Sent | requested/sent milestone | Preserve date/raw |
| U Needs tidak terpenuhi | opportunities.unmet_needs | Text |
| V Last Status | stage_id, temperature, outcome + raw | Exact alias yang dikenal; multi-status review |
| W Alasan Lost Deal / Reject | loss_reason_id + note | Catalog mapping + raw |
| X Assigned Closer | opportunities.closer_id | Approved user mapping |
| Y Status Handover | handovers.status | Done/Partial/Belum dengan mapping eksplisit |
| Z Catatan Next Action | next_action / task note | Teks utuh; due date hanya jika eksplisit |
| AA Data Masuk | opportunities.entered_on | Legacy date, null jika unavailable |
| AB Prev. Status | imported opportunity events + raw history | Parse timestamp/status hanya yang valid; timezone asal perlu validasi |
| AC Stagnant | legacy stagnant label | Jangan menganggap angka lama sama dengan definisi baru |
| AD Rotten Days | legacy stage age | Recompute baru hanya bila stage_entered_at valid |
| AE Evaluasi Meet | meeting evaluation note | Related activity/imported note |
| AF Ekstrak stagnant | legacy computed numeric evidence | Derived, tidak dijadikan sumber aktivitas |
| AG Intervensi Lead | interventions.lead flag/context | Preserve boolean/unknown |
| AH Intervensi Manager | interventions.manager flag | Approved actor mapping bila tersedia |
| AI Konteks intervensi | interventions.context | Text |
| AJ Last Edit/update | source_updated_at | Bukan updated_at transaksi migrasi |
| AK Tanggal Intervensi | interventions.occurred_on | Cache valid + provenance; formula lama flag |
| AL Stages Date | stage_entered_at candidate | Check against parsed event history |
| AM Next Stages | legacy next_stage_hint | Jangan memajukan stage otomatis |
| AN Status SLA | legacy SLA result | Recompute policy baru terpisah; show unknown bila belum bisa |
| AO Tanggal HO | handovers.occurred_on | Preserve cached date/raw |

Kolom A yang tidak berheader, serta sel ekstra di luar header, disimpan pada raw payload dan diperiksa bila berisi data literal. Tidak dibuang karena tidak punya label.

## 8. Pemetaan S06 — Dashboard Ideation

| Kolom | Target / perlakuan |
| --- | --- |
| A No | Legacy source number |
| B Company | Company/lead crosswalk; opportunity optional dipilih dengan konteks |
| C PIC | ideation.assignee_id |
| D Product Interest | Product interest join; formula spill ditangani sebagai derived evidence |
| E Data Masuk | requested_on; hasil spill tidak otomatis mengalahkan input |
| F Budget (Prakiraan) | estimated_budget + raw lokal/formula cache |
| G Needs | Brief/needs; teks multiline |
| H Catatan | Work notes dan raw history |
| I Status | legacy sales_status_raw; jika canonical cocok, tampil sebagai linked opportunity summary setelah link verified |
| J Ideation Project | idea/solution draft |
| K Budget | solution budget, terpisah dari prakiraan F |
| L Tanggal | work/report date, makna final validasi owner |
| M Keterangan | delivery/context note |
| N Status Ide | work_status/deck_origin; On Progress, Not Started, Deliver to PROD, Deck by BD dipetakan terpisah |
| O Deck | Attachment/legacy link atau unresolved filename |
| P Week | Legacy week; recompute ISO week dari tanggal valid secara terpisah |
| Q column 1 | Legacy outcome/raw; tidak dibuang walau header generik |

Formula spill D dapat melintasi E:F:G dst.; raw formula + cache + authored cell harus dibedakan dalam staging. Nilai yang tidak konsisten tidak ditimpa otomatis dari Potential pertama dengan nama sama.

## 9. Pemetaan S07 — Dashboard BD

| Kolom | Target / perlakuan |
| --- | --- |
| A No | Legacy source number |
| B PIC | bd.assignee_id |
| C Nama | contacts.name; dapat menjadi lead individual bila organisasi kosong |
| D Organisasi/Komunitas | companies.display_name; entity_type sesuai bukti |
| E Kategori | BD category Connector/Inner Circle/NGO/Komunitas |
| F Email | contacts.email raw/normalized |
| G WA | contacts.phone raw/normalized |
| H IG | contact social link/handle, validasi URL terpisah |
| I Linkedin | contact social link/handle |
| J Action | bd.action_note / activity, bukan enum yang dipaksakan |
| K Status | BD canonical status + raw; Direct Prospect/Lost/Proposal |
| L Tanggal | activity/entry date perlu definisi owner |
| M Week | Legacy week + ISO calculated if valid date |

Row 1 adalah grouping header; row 2 subheader. Jangan mengimpor “Nama” atau “Email” sebagai kontak bisnis.

## 10. Pemetaan S02 — Request Documents

| Kolom | Target / perlakuan |
| --- | --- |
| A No | Legacy request number |
| B Pemohon (Company) | request subject + candidate company/deal/opportunity; isi kadang mencantumkan jenis dokumen dalam nama |
| C Catatan | request notes |
| D Lampiran | Attachment links/legacy labels; relationship XML diperiksa saat migrasi |
| E PIC | request assignee atau requester perlu konfirmasi; preserve legacy PIC |
| F Docs | document/work type catalog |
| G Type Request | request_kind catalog |
| H RAB/Invoice | related reference/value raw; tipe final tidak diasumsikan semua nomor invoice |
| I Req date | requested_on |
| J Date Sent | sent_on/completed evidence |
| K Days to Deliver | Legacy elapsed result; validasi `NETWORKDAYS(I,J)-1` bila bisa |
| L Status | work_status canonical; blank unknown |
| M SLA Status | legacy SLA label + raw; policy baru tidak direkonstruksi hanya dari label |
| N Week | Legacy week dari request date; ISO terpisah |
| O tanpa header | Raw extra/source evidence; review semua sel literal/formula, tidak dibuang atau dianggap field baru otomatis |

Pemohon bertipe teks bebas tidak boleh dipotong nama company otomatis tanpa review. Request tanpa link yang pasti tetap dapat diimpor ke legacy queue dengan issue visible; jangan menempelkan ke proyek pertama secara sembarang.

## 11. Pemetaan S05 — Sales Deal

| Kolom | Target / perlakuan |
| --- | --- |
| A Column 1 | Legacy deal number; bukan urutan row baru |
| B Tanggal Deal | deals.deal_on |
| C QL | legacy role + approved user mapping; arti singkatan dikonfirmasi |
| D CL | closer user mapping; alias per tim |
| E BD | BD user mapping |
| F Nama Perusahaan | Company/lead snapshot + crosswalk |
| G Sektor | Industry snapshot + catalog |
| H Source | Deal acquisition snapshot; Retensi dll tidak ditimpa otomatis dari taxonomy baru |
| I Region | Region snapshot |
| J Product | Deal line item product/variant, raw label |
| K Lokasi Project | Deal/project location |
| L Durasi Kerjasama | duration_text; struktur date bila ada bukti |
| M Jumlah Pohon | tree_count integer valid |
| N Jumlah Partisipan* | participant_count integer valid |
| O Tanggal Penanaman | planting_on nullable |
| P Reportase Monitoring | Legacy schedule text + monitoring_schedules candidate; formula EDATE perlu konfirmasi interval/cakupan |
| Q Nilai Projek | agreed_value numeric + currency assumed IDR hanya jika disetujui data owner |
| R Skema | Scope/terms text, tidak dibatasi enum termin |
| S % Dokumen Beres | Legacy admin progress; recompute baru dari item applicability |
| T Link Kerjasama | Related attachment/external HTTPS link |
| U Campaign Partner | Campaign partner flag |
| V Page Partner | Page partner flag |
| W RAB | RAB flag/reference sesuai tipe sumber |
| X CSAT | Raw score; scale dan valid range belum terkonfirmasi |
| Y Quartal | Derived legacy; ISO/calendar quarter baru dari deal_on |
| Z Bulan | Derived legacy; month date-based baru |
| AA Alasan Deal | Reason narrative |
| AB Kategori | Deal reason category catalog |
| AC Upsell | Upsell flag |
| AD Kategori Upsell | Upsell category |
| AE Konteks Upsell | Upsell context |
| AF Intervensi Leads | Intervention flag |
| AG Konteks Intervensi | Intervention context |
| AH Margin | Raw value + unit/basis review; jangan nebak persen atau rupiah |
| AI Week | Legacy WEEKNUM; ISO week-year baru terpisah |
| AJ Bundled Offering | Bundled flag |
| AK Project Random | Existing business flag; definisi perlu owner |
| AL Ideation Activities | Ideation involvement flag |
| AM Column 39 | Legacy company-no key; preserve cache/array formula, disambiguasi ke UUID |

Deal existing tanpa Potential yang dapat dibuktikan tidak dibuatkan opportunity palsu. Import sebagai legacy_origin dengan source evidence dan review; data baru tetap wajib berasal Potential.

## 12. Pemetaan S04 — Admin

| Kolom | Target / perlakuan |
| --- | --- |
| A No | Legacy row number, hanya evidence |
| B/C/D Nama/Nominal/Product | Candidate deal linkage dan cached snapshot; bukan master deal baru |
| E Provide doc apa aja | Required/optional applicability notes untuk template review |
| F Doc dari mereka | Incoming document notes/attachments |
| G Catatan | Admin case note |
| H MOU Drafting terkirim | Checklist draft MoU sent |
| I MOU tertandatangani | Checklist signed MoU |
| J Invoicing | Checklist invoice document; tidak sama dengan invoice issued |
| K Bukti Transfer | Checklist evidence uploaded; bukan cash verified |
| L Vendor Docs | Checklist vendor docs |
| M Quotation | Checklist quotation |
| N BAST | Checklist BAST |
| O Misc. | Checklist miscellaneous dengan applicability review |
| P Link arsip | Legacy link/label atau archive collection |
| Q % Dokumen Beres | Legacy COUNTIF/COUNTA; recompute policy baru dan laporkan beda |
| R RAB Panel | Separate RAB panel item/flag; tidak dimasukkan denominator lama H:O tanpa keputusan |
| S note to sani… | Internal admin note |
| U jawaban dari sani | Response note; actor/time hanya bila tersedia |

Kolom T kosong tidak dianggap field hilang. TRUE/FALSE dinormalisasi typed boolean, namun FALSE saja tidak cukup menentukan apakah dokumen required atau not applicable. Checklist applicability perlu template/kasus review.

## 13. Pemetaan S03 — Piutang

| Kolom | Target / perlakuan |
| --- | --- |
| A ID Tanam | External project/planting reference, bukan PK baru |
| B Nama Perusahaan | Legacy company-no deal crosswalk; validasi dengan agreed value/proof |
| C Tanggal Penanaman | Cached deal planting date; derived bukan due date |
| D Nilai Project | Cached agreed value; reconcile ke Sales Deal |
| E Termin | Billing plan scheme raw/canonical |
| F Piutang | Installment label/context, contoh Termin 2 |
| G Sudah bayar | Legacy cumulative cash; jangan dijadikan transaksi bank dengan tanggal fiktif |
| H Pajak | Legacy settlement/tax amount; recognized status dan evidence review |
| I Kurang bayar | Legacy outstanding baseline, dibanding D−G−H |
| J Status KPI Lag payment on time | Legacy KPI label; On-going/Cek Mutasi bukan ledger paid |
| K Bulan Payment | Legacy period text, bukan payment_on date |
| L Ket. | Collection notes dan evidence terms |
| M Estimasi Pembayaran | collection estimated_payment_on; bukan contractual invoice due_on tanpa bukti |
| N Kualitas Next Action Aging | collection next_action_status raw/canonical |
| O Aging | Legacy days (beberapa memakai TODAY−M); recompute baru terpisah dari due_on valid |
| Sel di luar A:O | Raw extra, contoh formula tambahan di P; review sebagai total/derived helper, bukan invoice tambahan otomatis |

Row 1 berisi catatan proses, tanggal acuan dan total. Simpan sebagai workbook metadata/control total, bukan record piutang. Formula total `SUM(I3:I1478)` dipakai hanya sebagai baseline setelah memeriksa cache dan cakupannya.

## 14. Keuangan legacy dan opening balance

Data existing tidak cukup untuk merekonstruksi semua nomor invoice, tanggal issue/due, tanggal pembayaran, bukti bank, serta status pengakuan pajak. Migrasi tidak membuatnya seolah lengkap.

1. Finance menyetujui cutover date dan saldo per deal/customer/currency dari sumber asli yang dibekukan.
2. Bila invoice/payment evidence tersedia, impor ledger dengan referensi nyata dan reconcile ke saldo baseline.
3. Bila detail tidak tersedia, buat opening receivable dengan `origin=legacy_opening`, reference sumber, as-of date dan saldo yang disetujui. Ini entry saldo awal terpisah, bukan invoice penagihan baru ke klien atau pembayaran bank fiktif.
4. Opening entry tidak boleh dihitung bersamaan dengan issued invoice pengganti untuk saldo yang sama. Bila detail kemudian dilengkapi, lakukan replacement/reclassification terkontrol yang menjaga net balance dan audit.
5. Aging opening balance unknown sampai due date asli disahkan. Jangan memakai estimasi pembayaran M sebagai tanggal jatuh tempo kontraktual secara diam-diam.
6. Legacy cash/pajak disimpan sebagai reconciliation evidence; hanya settlement yang disetujui Finance mengurangi saldo pada model baru.

Target total uang harus cocok sampai satuan minor currency (IDR menggunakan ketelitian penyimpanan 0,01 sesuai model) atau punya penjelasan dan approval adjustment eksplisit. Jangan menggunakan toleransi persen untuk menyembunyikan selisih transaksi.

## 15. Tahap migrasi dan cutover

```mermaid
flowchart LR
  Freeze[Salinan sumber immutable + hash] --> Stage[Staging raw + cache + formula]
  Stage --> Normalize[Normalisasi bertipe]
  Normalize --> Review[Review crosswalk dan exception]
  Review --> DryRun[Dry-run / reconciliation]
  DryRun --> Approve[Data owner sign-off]
  Approve --> Load[Apply per batch transactional]
  Load --> Validate[FK, counts, balances, UAT]
  Validate --> Cutover[Cutover aplikasi]
```

Urutan load: catalog/user mapping → company/contact/lead → Potential + history → Ideation/BD → legacy/new deal links → document requests/versions → admin/checklist → billing opening/ledger approved → archive/notification references. Outbound/Tracking menyusul setelah sumber tersedia, tanpa mengubah canonical ID hasil migrasi awal.

Staging mencatat setiap baris sebagai `accepted`, `needs_review`, `rejected`, `template_only`, atau `superseded`. Status review bukan error yang disembunyikan. Setiap imported row menunjuk target atau alasan tidak diimpor, sehingga `all classified rows = seluruh source rows yang diperiksa` dapat direconcile.

Dry-run menghasilkan counts per source/entity, duplicate candidates, unmatched FKs, invalid dates/amounts, required fields kosong, orphan notes/files, dan perbandingan nilai. Apply memakai batch kecil dan checkpoint; gagal satu chunk tidak mengulang chunk committed. Re-run identity yang sama tidak menggandakan business entity.

Sebelum cutover, sepakati freeze window pendek, backup database/schema dan object manifest, hentikan input Excel atau capture delta eksplisit, lalu hash ulang sumber final. Jika Excel tetap diedit tanpa delta capture, tidak boleh mengklaim migrasi final telah selesai. Setelah cutover Excel menjadi read-only archive; aplikasi menjadi system of record. Hindari dua arah sync ad hoc.

## 16. Rekonsiliasi wajib

| Pemeriksaan | Lulus bila |
| --- | --- |
| File integrity | Hash sebelum/sesudah inspeksi sama; source frozen tersimpan |
| Row accounting | Setiap row bisnis/non-anchor berisi data memiliki keputusan dan provenance |
| Relation | Tidak ada FK orphan, cross-company link tidak sah, atau unreviewed ambiguous merge pada record aktif |
| Identity | Stable UUID, approved aliases, source key unik; ulang apply tidak menambah entity tanpa perubahan yang disetujui |
| Potential | Semua multi-status terklasifikasi; unknown tetap terlihat; history tidak ditimpa timestamp import |
| Deal | Deal value/date/product/client + legacy key cocok source atau exception disetujui |
| Admin | Relasi per deal verified; checkbox dan NA applicability benar, denominator progress dapat ditelusuri |
| Finance | Balance per deal/currency dan total baseline sesuai; opening vs invoice tidak double-count; unverified cash tidak dianggap settled |
| Document | Type/status/request/sent dates preserved; missing file/link dilaporkan; SLA unknown tidak dianggap on-time |
| Attachment | Object hash/count/size cocok manifest; akses privat diuji; label tanpa URL tidak dipalsukan |
| UX | Detail record lintas modul memperlihatkan client/project yang tepat setelah sort/filter |

## 17. Rollback

Sebelum live write, rollback dapat mengembalikan snapshot schema/data dan object manifest atau membatalkan import batch yang belum direferensikan. Jangan melakukan delete batch massal jika sudah ada aktivitas baru/ledger live.

Setelah aplikasi menerima transaksi, hentikan mutasi dengan maintenance mode terotorisasi, capture delta dan ledger, pilih forward fix atau restore + replay delta dengan DBA/data owner, verifikasi saldo, baru buka kembali. Excel archive tidak otomatis menjadi sumber yang lebih baru. Jangan menghapus pembayaran sah atau memutar sequence tanpa analisis.

## 18. Batas pekerjaan yang sudah dilakukan

Inspeksi dan profil agregat selesai. Per 19 Oktober 2026, schema PostgreSQL dan fitur [impor selektif sembilan format](IMPORT.md) sudah dibangun. Parser diverifikasi read-only terhadap sumber asli; [hasil agregat](import-source-verification.json) menyertakan hash dan baris review. Data bisnis belum dipindahkan; commit menunggu OAuth Drive aplikasi. Belum dilakukan ekstraksi binary lampiran, rekalkulasi engine spreadsheet asal, matching manual perusahaan/proyek, financial sign-off, cutover atau rekonsiliasi snapshot opening menjadi ledger operasional. Data pribadi contoh baris tidak disalin ke narasi dokumentasi.
