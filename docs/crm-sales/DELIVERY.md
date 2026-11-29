# Rencana implementasi dan UAT

> Pembaruan build v0.4: lihat [IMPLEMENTATION](IMPLEMENTATION.md) dan [OPERATIONS](OPERATIONS.md) serta [FIELDS-WORKFLOW](FIELDS-WORKFLOW.md) untuk perilaku nyata terbaru. Stage/intensity kini independen dan wajib; profil, meeting, proposal, handover serta minggu masuk sudah dibangun; bagian target/roadmap di bawah tidak menyatakan semuanya telah diimplementasikan.

Versi 1.2 · 18 Oktober 2026 · Dokumen ini merinci pekerjaan berikutnya; tidak menyatakan aplikasi sudah dibangun.

> Keputusan build 1.2: role final QL/CL/BD/Lead/Admin/Analyst/Manager; seluruh file memakai Google Drive. Login aktif username/password. Status implementasi v0.1, runtime Node, schema crm_lh dan pekerjaan lanjutan ada pada [IMPLEMENTATION](IMPLEMENTATION.md); target lama tidak menyatakan seluruhnya sudah dibangun.

## 1. Urutan implementasi

| Tahap | Hasil konkret | Dependensi / gate selesai |
| --- | --- | --- |
| 0 — Validasi teknis & proses | DB16 connectivity spike, benchmark Worker/auth, role mapping, keputusan storage dan kebijakan finansial | Tidak membuka DB tanpa TLS; hasil benchmark menentukan free/paid/runtime |
| 1 — Foundation | Repo/CI, schema CRM, login user/admin email-password, undangan, MFA admin, policy server, action logs, tokens/theme, app shell | Login/MFA/scope/access tests, route/deep-link, theme/keyboard |
| 2 — Acquisition | Company/contact, All Leads, Outbound, duplicate queue, filters/saved views | Lead identity stabil; quick-create dan promote idempotent |
| 3 — Pipeline | Potential, Tracking, events, tasks, handover/intervention, stage/SLA policy | Same aggregate projection; conflict dan history tests |
| 4 — Collaboration | Ideation, BD, Request Documents, versions, private file flow | All Leads→kolaborasi→Potential, document feedback and permission |
| 5 — Commercial | Won proposal/approval, Sales Deal, checklist Admin, billing draft | Atomic conversion dan distinct document/payment states |
| 6 — Finance | Invoice, legacy opening, payment verification, allocation/reversal, aging, collection | Finance owner sign-off; invariant/concurrency tests |
| 7 — Operations | Inbox/reminders, laporan, import UI/CLI, quota dashboard, backup/restore runbook | Jobs retry/dedupe, exports scoped, restore drill |
| 8 — Migration rehearsal & pilot | Dry-run seluruh sumber, crosswalk review, reconciliation, UAT pilot | Semua mismatch terbuka mempunyai owner; blocker diselesaikan sebelum cutover |
| 9 — Cutover | Final freeze/delta, backup, apply, validation, users onboarding | Rekonsiliasi final, rollback plan, tim menerima app sebagai system of record |

Tidak ada estimasi kalender yang dipaksakan sebelum jumlah developer, jumlah user, konektivitas DB dan scope integrasi dipastikan. Tahap tidak mengizinkan menghilangkan modul inti; cutover menunggu seluruh rantai yang dipakai tim.

## 2. Backlog implementasi

| ID | Pekerjaan | Deliverable / bukti penerimaan |
| --- | --- | --- |
| ENG-01 | Runtime/DB spike | Report DB16 actual, TLS, latency, limits, origin pool, auth callback CPU |
| ENG-02 | Schema/migrations | Tables/FK/index, seed canonical catalogs, dedicated roles; migrate staging lalu rollback compatibility check |
| ENG-03 | Auth/authorization | Invite allowlist, session revocation, own/team/all policies; API/file/search/export coverage |
| ENG-04 | Shell/theme | Sidebar, global search, responsive layout, semantic tokens, light/dark/system |
| ENG-05 | Shared components | Table/filter/form/drawer/dialog/toast/alert/upload + state fixtures sintetis |
| ENG-06 | Company/contact/lead | ID stable, dedupe review, source version, no fake dates |
| ENG-07 | Outbound | Prospect list, attempt/result, create/link lead, repeated promote recovery |
| ENG-08 | Opportunity | Lead selection/autofill, BANT, product joins, stage/outcome separation |
| ENG-09 | Tracking/tasks | Timeline, stage transaction, next action, meaningful activity projection |
| ENG-10 | Handover/intervention | Ownership history, accept/return, manager rationale |
| ENG-11 | Ideation | Brief/ide/deck version, work status, create/link Potential |
| ENG-12 | BD | Contact/organization/category/action, create/link Potential |
| ENG-13 | Document request | Request kind/type, SLA policy version/calendar, review/revision/delivery |
| ENG-14 | Files | Private upload/download, quarantine/scanning policy, orphan cleanup, legacy unresolved links |
| ENG-15 | Won | Proposal/approval and atomic create deal/admin/billing plan, idempotency and timeout recovery |
| ENG-16 | Admin case | Required/optional/NA checklist, versioned template, document progress denominator |
| ENG-17 | Billing/invoice | Terms confirmation, issue/due date, lifecycle, immutable issued snapshot |
| ENG-18 | Payment | Verify, allocations, currency matching, row lock, reversal and balance projection |
| ENG-19 | Legacy opening | Approved baseline entry, provenance, replacement without double count |
| ENG-20 | Collection | Contractual aging, estimated date separate, next action, as-of reporting |
| ENG-21 | Inbox/jobs | Transactional event, bounded dispatch, reminder dedupe, preferences/permissions |
| ENG-22 | Reports/export | Explicit metric definitions, filter drilldown, scoped export and CSV injection mitigation |
| ENG-23 | Import tooling | Staging, deterministic crosswalk, dry-run, review, chunk/checkpoint, row reports |
| ENG-24 | Ops/backup | Structured logs, quotas, alerts, backup/schema + object manifest, restore rehearsal |
| ENG-25 | End-to-end readiness | UAT matrix, visual/a11y review, no blocker, signed reconciliation and cutover record |
| ENG-26 | Dual login/akun | Aktivasi/reset, MFA/enrollment/recovery, sesi elevated, bootstrap dan last-admin concurrency guard |
| ENG-27 | Semua-action logging | Action registry/middleware/client intents, hasil gagal/ditolak/read/job, masked safe diff, log viewer/export dan retention/archive |
| ENG-28 | Configuration center | Typed registry seluruh group, scope inheritance, draft/diff/publish/revert, permission/version, secret metadata dan policy history |

## 3. Pemetaan kebutuhan pengguna → bukti implementasi

| Kebutuhan | Requirement | Spesifikasi/handoff | UAT |
| --- | --- | --- | --- |
| Input langsung All Leads | FR-01 | DESIGN All Leads; acquisition model | UAT-01 |
| Outbound→All Leads | FR-02 | Prospect promote command | UAT-02 |
| All Leads→Potential, autofill | BR-03 / FR-03 | Lead picker + relational link | UAT-03 |
| Potential→Tracking→Potential | FR-04 | Shared aggregate/event transaction | UAT-04 |
| Potential→Jurnal Sani | FR-07 | Request type/kind/SLA/version | UAT-07 |
| Potential deal→Sales Deal | FR-08 / BR-08 | Atomic won approval | UAT-08/09 |
| Sales Deal→Piutang dan Admin | FR-09/10 | Admin case + billing draft, issue invoice | UAT-10/11 |
| All Leads→Ideation→Potential | FR-05 | Work item relationship | UAT-05 |
| All Leads→BD→Potential | FR-06 | Work item relationship | UAT-06 |
| Shared PostgreSQL 16 | NFR-01 | ARCHITECTURE isolasi, network, pool | UAT-21 |
| Hosting gratis / opsi Vercel | Architecture §2 | Free feasibility report + paid fallback | UAT-22 |
| Existing Excel dipindah nanti | NFR-10 | MIGRATION seluruh sumber/kolom | UAT-18/19 |
| Smooth/clean/light-dark | NFR-04/05/09 | DESIGN tokens/layout/motion | UAT-16/17 |
| Feedback/hover/loading/error | NFR-09 | DESIGN component/state matrix | UAT-15/16 |
| Notifikasi | FR-11 | Outbox/inbox/reminder | UAT-14 |
| UI UX Pro Max | Design reference | Commit + query record dalam DESIGN | Review desain kontekstual |
| Login user/admin | FR-13 / AC-10 | ADMINISTRATION: dua portal, satu identity, MFA/RBAC | UAT-25 |
| Logs semua aksi | FR-14 / AC-11 | ADMINISTRATION: registry, outcome, append-only, safe masking | UAT-26 |
| Configuration semua setting | FR-15 / AC-12 | ADMINISTRATION: seluruh group, scope/type/version/publish/revert | UAT-27 |

## 4. Skenario UAT utama

Gunakan data sintetis dan PostgreSQL 16 terisolasi. Uji kritis dilakukan pada API/service dan UI; jangan menganggap klik UI saja membuktikan atomicity atau policy database.

| ID | Skenario | Hasil yang wajib |
| --- | --- | --- |
| UAT-01 | Buat lead manual, kontak opsional, duplicate name | Lead valid; warning duplicate menawarkan compare; perusahaan berbeda tetap bisa dibuat dengan alasan |
| UAT-02 | Promote satu prospect outbound dua kali, termasuk concurrent request | Satu link lead; asal campaign/channel tersimpan; record outbound tetap ada |
| UAT-03 | Dari Potential pilih lead; buat proyek kedua untuk company sama; sort All Leads | Identitas autofill, opportunity ID berbeda; relasi tidak berubah karena sort |
| UAT-04 | Catat meeting + stage di Tracking; user kedua menyimpan versi lama | Current Potential dan timeline konsisten; user kedua 409 tanpa lost update |
| UAT-05 | All Leads→Ideation→buat Potential, lalu coba link existing | Lead/brief/deck/history tetap terhubung; user memilih new vs link; tidak duplicate tak disengaja |
| UAT-06 | All Leads→BD→Potential untuk kontak tanpa organisasi | Identitas individual valid; tidak membuat company palsu; kontak/social link dipertahankan |
| UAT-07 | Request MoU, revisi, waiting client, selesai dengan versi hasil | Requester/assignee benar, policy/calculation terlihat, version history retained; Potential menerima status/output |
| UAT-08 | Approve won tanpa planting date, lengkap bukti/waiver | Deal dibuat sah; admin dan billing draft tepat satu; tidak ada issued AR otomatis |
| UAT-09 | Inject failure saat membuat admin item; retry won setelah timeout post-commit | Failure sebelum commit rollback seluruhnya; retry committed result tidak double deal |
| UAT-10 | Vendor docs NA, 5 completed dari 7 required; semua NA | Progress 5/7; semua NA menampilkan tidak ada wajib, bukan 100%; NA reason tercatat |
| UAT-11 | Issue dua termin lalu partial pay, tax pending dan verified withholding | Draft bukan AR; tax pending tidak settled; saldo dapat ditelusuri per invoice/termin |
| UAT-12 | Dua user allocate pembayaran yang sama bersamaan; reversal | Alokasi total tidak melebihi cash/saldo; row locks menjaga invariant; reversal memulihkan saldo sekali |
| UAT-13 | Due date hari ini, kemarin, overdue 30/31/60/61/90/91; paid; estimated date berubah | Bucket exact, paid tidak overdue; estimated date tidak menggeser contractual aging; unknown due tetap unknown |
| UAT-14 | Assignment + repeated outbox delivery + expired permission | Satu inbox event per recipient; job retry tidak duplicate; user tanpa izin tidak melihat payload sensitif |
| UAT-15 | 401/403/404/409/422/429/500/503, offline dan timeout mutasi | Copy/recovery sesuai DESIGN, draft dipertahankan sebisanya, status mutasi dicek sebelum retry, tidak fake success |
| UAT-16 | Light/dark/system, hover/focus/pressed/loading/success, reduced motion | Semantic parity; action tetap responsif; feedback tidak hanya warna; layout tidak bergeser |
| UAT-17 | 375/768/1024/1440, 320 fallback, keyboard, zoom/reflow, screen reader | Tidak kehilangan action/context; focus tidak tertutup; form errors dan drag alternative dapat dipakai |
| UAT-18 | Import sembilan frozen sources, unknown dates, 44 ambiguous + 4 missing name pairs | Semua source row terklasifikasi; review visible; tidak auto-merge salah; source hashes tetap sama |
| UAT-19 | Re-run identical batch, file revisi dengan row reorder, legacy opening replacement | Identical tidak duplicate; revised source perlu crosswalk; net financial balance tetap sama |
| UAT-20 | Non-Finance mencoba API/file/export/search finance, user disabled dengan cookie lama | Semua jalur menolak secara server, tidak hanya menu hidden; user disabled segera tidak bisa akses |
| UAT-21 | Runtime role mencoba schema lain/DDL; origin pool under load | Tidak berhak mengakses aplikasi lain atau DDL; koneksi tetap dalam alokasi shared |
| UAT-22 | Beban sesuai asumsi awal, auth/won/payment callback CPU, quota exhaustion | P95/p99 dilaporkan; free dipilih hanya bila headroom cukup; outage recovery tidak loop retry |
| UAT-23 | Restore DB/schema + sequence/auth + attachment manifest ke staging | Counts/FK/ledger/checklist/file hash benar; identity tidak bergeser; RPO/RTO diukur |
| UAT-24 | ISO year boundary, weekend/libur, SLA same-day, waiting/reopen | Kalender/policy version dipakai; legacy WEEKNUM tidak diam-diam ditafsir ISO |
| UAT-25 | User akses console, admin MFA/recovery, token reset reuse, payload role palsu, dua admin dicabut serentak | User ditolak server; MFA wajib; token expiry/single-use; admin terakhir aman; sesi revoked langsung ditolak |
| UAT-26 | Setiap action registry: sukses/gagal/ditolak/read/export/job/client; log outage; log dibaca/diekspor | Semua action aplikasi otoritatif terekam tanpa sampling, mutation+audit atomik, safe masking, client tidak memalsukan actor/outcome, reader tanpa recursion |
| UAT-27 | Semua setting group, inherited override, invalid type/range/cycle, concurrent publish, revert dan secret GET | Validasi dan permission server, conflict jelas, history/policy tetap benar, core guard tidak dapat dimatikan dan secret tidak bocor |

## 5. Strategi pengujian

- Unit domain: canonical transitions, money/decimal calculations, aging boundaries, calendar/SLA rules, meaningful activity dan checklist denominator. Uji aturan bisnis yang rentan salah, bukan getter/setter sederhana.
- Integration PostgreSQL 16: foreign key/unique, expected version, two simultaneous requests, row lock allocation, failure rollback, idempotency payload mismatch, import repeatability dan query scope.
- E2E: jalur acquisition sampai settlement, Ideation/BD route, dokumen/revisi, deep link refresh, session expiration dan no-permission response.
- Visual/a11y: compare tokens/theme/state fixtures, axe bila sesuai, keyboard/screen reader manual. Automated checker tidak menggantikan manual reading/focus test.
- Performance: data sintetis sesuai NFR, profile Worker CPU dan origin DB latency, pagination/query count, asset bundle, foreground polling multi-tab.
- Migration: deterministic counts/provenance, source hash preservation dan financial reconciliation; raw source tidak diperbaiki sebagai bagian import.

## 6. Keputusan bisnis yang perlu divalidasi sebelum produksi

| ID | Hal yang belum pasti | Default usulan untuk spesifikasi | Owner yang disarankan |
| --- | --- | --- | --- |
| DEC-01 | Pengguna/role/team riil | Multi-role dengan own/team/all; mapping PIC manual | Sales manager + admin |
| DEC-02 | Arti QL/CL dan CSS/PAT | Preserve legacy labels sampai dikonfirmasi | Sales manager |
| DEC-03 | Kalender, timezone dan hari libur | Asia/Makassar, Senin–Jumat; holiday configurable | Operations |
| DEC-04 | SLA stage/doc/type, pause policy | Tanpa policy → unknown; tidak invent target; waiting default tidak pause | Manager + Document/Admin |
| DEC-05 | Gate won dan approval | Closer propose, manager approve; proof/waiver required | Sales manager |
| DEC-06 | Arti project berjalan pada Tracking | Sales activity + optional post-deal follow-up; PM penuh belum scope | Sales + Delivery |
| DEC-07 | Unit margin, CSAT scale, durasi, monitoring | Raw retained; structured normalization setelah disepakati | Sales/Finance/Delivery |
| DEC-08 | Pajak/withholding, invoice due, payment verification | Hanya recognized evidence mengurangi saldo; no hardcoded rate | Finance |
| DEC-09 | Opening balances dan historical relation | Finance sign-off per deal/currency; unresolved ageing unknown | Finance + data owner |
| DEC-10 | Host PG16, TLS, privilege, connections, backup | Separate CRM schema/runtime; no assumptions about remote access | DBA/provider |
| DEC-11 | Kelayakan hosting gratis | Cloudflare candidate; benchmark first; paid fallback bila perlu | Tech owner |
| DEC-12 | Provider dan delivery aktivasi/reset | Email/password utama + MFA admin; Google opsional; email provider atau kanal operator terverifikasi perlu ditetapkan | Admin/IT |
| DEC-13 | File storage/scan, link arsip, retensi | Private storage; pilot boleh approved archive links; no public attachments | Admin/IT |
| DEC-14 | Outbound dan Tracking sources | Desain proposed; data mapping menunggu workbook/definisi | Sales/data owner |
| DEC-15 | Source awal vs Q4 canonical | Taxonomy version dan alias; tidak rewrite atribusi lama | Marketing/BD |
| DEC-16 | Freeze window dan cutover date | Rehearsal lalu freeze/delta eksplisit | Product owner + data owner |

Default ini membuat rancangan dapat dikerjakan dan ditinjau. Pengisian credential, tarif pajak, SLA, akun user dan saldo produksi memerlukan data nyata; dokumen tidak menganggapnya sudah disetujui atau dijalankan.

## 7. Definition of done

Satu fitur selesai setelah perilaku sesuai PRD, semua state interaksi relevan tersedia, hak akses diperiksa di server, audit/feedback terbentuk, pengujian risiko utamanya lulus, dan light/dark serta responsive tidak menghilangkan fungsi.

Sistem siap cutover setelah seluruh modul inti terhubung, tidak ada blocker transaksi/akses, sumber final dibekukan dan direconcile, semua issue migrasi aktif mempunyai keputusan, backup dan restore berhasil, limit hosting terukur, dokumentasi operator tersedia dan role pemilik proses menerima hasil UAT. UI yang menarik atau build berhasil saja belum cukup untuk menyatakan CRM siap produksi.

FR-13–15 dan AC-10–12 pada [ADMINISTRATION](ADMINISTRATION.md) termasuk gate cutover. ENG-26–28 dikerjakan mulai foundation dan diselesaikan lintas modul; bukan fitur yang ditunda setelah launch. Benchmark hosting wajib memasukkan password/MFA dan volume semua-action logs.
