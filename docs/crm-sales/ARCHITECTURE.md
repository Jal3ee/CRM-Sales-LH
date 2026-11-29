# Arsitektur — CRM Sales LH

> Produksi 19 Oktober 2026: React/Hono/Node 24 dan PostgreSQL 16.15/TLS berjalan di VPS. Caddy HTTPS, database/API loopback, Drive untuk file, systemd untuk aplikasi/backup. [Arsitektur dan operasi terpasang](VPS-DEPLOYMENT.md) menggantikan usulan hosting awal di bawah. Cloudflare/Render/Neon tidak dipakai.

> Pembaruan build v0.4: lihat [IMPLEMENTATION](IMPLEMENTATION.md) dan [OPERATIONS](OPERATIONS.md) serta [FIELDS-WORKFLOW](FIELDS-WORKFLOW.md) untuk perilaku nyata terbaru. Stage/intensity kini independen dan wajib; profil, meeting, proposal, handover serta minggu masuk sudah dibangun; bagian target/roadmap di bawah tidak menyatakan semuanya telah diimplementasikan.

Versi 1.2 · 18 Oktober 2026 · Target: shared PostgreSQL major version 16.

> Keputusan build 1.2: role final QL/CL/BD/Lead/Admin/Analyst/Manager; seluruh file memakai Google Drive. Login aktif username/password. Status implementasi v0.1, runtime Node, schema crm_lh_lh dan pekerjaan lanjutan ada pada [IMPLEMENTATION](IMPLEMENTATION.md); target lama tidak menyatakan seluruhnya sudah dibangun.

## 1. Keputusan arsitektur

Gunakan **modular monolith**: React/Vite untuk antarmuka dan Hono API untuk layanan bisnis. Deploy awal di **Cloudflare Workers dengan Static Assets**, akses PostgreSQL 16 existing melalui Hyperdrive dengan query caching dimatikan, dan simpan file privat di object storage. Integrasi database, auth, dan batas free tier harus dibuktikan melalui spike sebelum produksi. Arsitektur ini merupakan usulan untuk workspace yang saat ini belum memiliki codebase aplikasi.

React + Vite dan API pada Workers didukung oleh [panduan resmi Cloudflare](https://developers.cloudflare.com/workers/framework-guides/web-apps/react/). Hyperdrive mendukung PostgreSQL termasuk versi 16; dukungan protokol tidak menjamin database shared milik pengguna dapat dijangkau tanpa pemeriksaan jaringan. [Dukungan database/TLS](https://developers.cloudflare.com/hyperdrive/reference/supported-databases-and-features/).

## 2. Hosting dan batas biaya

Kondisi dokumentasi provider diperiksa 18 Oktober 2026; bukan kontrak harga dan perlu dicek ulang saat deploy.

| Opsi | Kesesuaian | Batas/konsekuensi | Keputusan |
| --- | --- | --- | --- |
| Cloudflare Workers Free + Static Assets | SPA + API ringan, PostgreSQL existing tetap dipakai | 100.000 request dinamis/hari dan 10 ms CPU/invocation; file statis gratis/tanpa batas request menurut dokumentasi | Kandidat awal gratis, wajib benchmark auth/command |
| Hyperdrive Free | Pool koneksi ke PostgreSQL existing | 100.000 database statement/hari; ketika kuota terlewati operasi gagal | Kandidat pooling; budget query diperhitungkan terpisah |
| Vercel Hobby | Demo personal sesuai ketentuannya | Hanya personal nonkomersial | Tidak dipilih untuk produksi CRM bisnis |
| Vercel Pro | Alternatif hosting komersial | Harga publik mulai USD20/bulan, penggunaan/seat tambahan mengikuti plan | Pilihan bila tim memilih Vercel dan menerima biaya |
| Workers Paid | Stack Cloudflare yang sama dengan kelonggaran limit | Minimum USD5/bulan ditambah penggunaan terkait | Jalur upgrade bila free CPU/kuota tidak cukup |

Sumber: [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [Hyperdrive pricing](https://developers.cloudflare.com/hyperdrive/platform/pricing/), [R2 pricing](https://developers.cloudflare.com/r2/pricing/), [Vercel Hobby](https://vercel.com/docs/plans/hobby), [Vercel pricing](https://vercel.com/pricing).

Biaya hosting aplikasi bisa USD0 selama memenuhi allowance. Biaya database shared existing, domain, backup di luar allowance, penyimpanan besar, dan layanan email bukan otomatis gratis. Default subdomain provider dapat dipakai untuk pilot. Aktivasi layanan/upgrade tidak dijalankan dalam penyusunan dokumen ini.

**Gate free tier:** uji p95 dan p99 CPU endpoint session, callback OAuth, list, won, payment, upload finalize dan scheduled batch. p99 harus memiliki headroom terhadap 10 ms per request; target engineering awal <8 ms, bukan jaminan. I/O menunggu database berbeda dari CPU, tetapi serialization/auth/validasi tetap memakan CPU. Jika callback/auth atau command tidak dapat memenuhi limit, gunakan paid plan atau runtime Node pada hosting yang disetujui; jangan menurunkan kontrol keamanan agar muat gratis.

Contoh budget asumsi: 25 user × 8 jam × polling inbox tiap 120 detik = 6.000 request/hari. Dengan 2 statement per poll menjadi 12.000 statement; ditambah 5.000 aksi/hari × rata-rata 8 statement = 40.000, dan 1.000 statement job ≈53.000/hari. Ini estimasi, bukan pengukuran. Poll hanya tab foreground, gunakan leader tab untuk menghindari duplikasi, dan berhenti ketika inactive. Batch dashboard dalam satu endpoint. Alert pada 70% dan 90% kuota; ukur statement auth, BEGIN/COMMIT, dan retry juga.

Estimasi di atas adalah baseline sebelum perluasan logs. FR-13–15 menambah password hashing/MFA, log setiap read/poll dan client action, serta storage/archive. Hitung ulang CPU dan statement lengkap sebelum menetapkan free plan; baseline 53.000 statement bukan anggaran final atau jaminan kecukupan.

## 3. Diagram sistem

```mermaid
flowchart TB
  User[Browser desktop / mobile] --> Assets[Cloudflare Static Assets: React SPA]
  User -->|HTTPS same origin /api| API[Worker Hono API]
  API --> Auth[Auth + session + RBAC]
  API --> Services[Domain services]
  Services --> HD[Hyperdrive: pooling, cache disabled]
  Auth --> HD
  HD -->|TLS verified| DB[(Shared PostgreSQL 16: schema crm_lh)]
  API --> Objects[Google Drive API: private CRM folders]
  API --> OAuth[Google OAuth provider]
  Cron[Scheduled Worker: bounded batches] --> Services
  Operator[Operator migration CLI / CI] -->|direct TLS, migration/import role| DB
  Operator --> Objects
  DB --> Backup[Backup export/provider backup]
```

Frontend tidak mempunyai password database, token service R2, atau Google client secret. Library auth memvalidasi email/password atau provider OAuth opsional; permission tetap berasal DB. Login admin menambahkan MFA/elevated session.

## 4. Stack usulan dan batas modul

| Lapisan | Pilihan | Alasan |
| --- | --- | --- |
| UI | React + TypeScript + Vite | SPA internal tidak memerlukan SEO/SSR; ringan dan mudah dipindah hosting |
| Routing/data | React Router + TanStack Query | URL state, cache per identity, invalidation dan pending state |
| Tabel | TanStack Table | Column visibility, sort/filter server, pagination; virtualize bila dibutuhkan |
| Komponen | Radix primitives / shadcn-style components + Tailwind | Fokus/accessibility primitives; visual tetap mengikuti DESIGN |
| Form/schema | React Hook Form + Zod | Typed validation dan schema kontrak bersama |
| API | Hono + TypeScript | Web-standard request handler, adapter portable |
| Auth | Better Auth email/password, MFA admin, database session; Google opsional | Hono dan invitation allowlist; hashing/MFA wajib benchmark terhadap limit runtime |
| Data | Drizzle ORM + node-postgres `pg` | Typed SQL, migration versioned, query tetap dapat diaudit |
| Database | PostgreSQL 16 shared, schema `crm` | Kebutuhan pengguna; tidak diganti D1 atau database browser |
| Lampiran | Google Drive API | Metadata di PostgreSQL, seluruh binary/ekspor/arsip di Drive |
| Job | Tabel outbox + scheduled handler | Durability tanpa mengandalkan request tetap hidup |
| Import awal | CLI terkontrol dengan checkpoint | Parsing Excel dan rekonsiliasi tidak berjalan dalam request CPU 10 ms |
| Pengujian | Unit domain, integration PostgreSQL 16, Playwright | Membuktikan transaksi, akses dan journey lintas modul |

Versi package dipilih saat implementasi berdasarkan release stabil dan kompatibilitas yang sudah diuji, lalu dikunci di lockfile. Rekomendasi auth didukung [integrasi Hono](https://better-auth.com/docs/integrations/hono), [Drizzle adapter](https://better-auth.com/docs/adapters/drizzle), dan [Google provider](https://better-auth.com/docs/authentication/google). Callback/session dan adapter di Workers tetap masuk spike kompatibilitas; belum diklaim telah diuji pada lingkungan ini.

```text
src/
  client/ app, routes, features, components, theme
  server/ api, auth, policies, repositories, jobs
  domain/
    acquisition/        companies, contacts, leads, outbound
    pipeline/           opportunities, activities, handovers
    collaboration/      ideation, bd, document_requests
    commercial/         deals, amendments, admin_cases
    finance/            billing_plans, invoices, payments, collections
    platform/           users, config, audit, notifications, imports
  contracts/            command schemas, response DTOs, error codes
db/
  schema, migrations, seeds
tools/
  import, reconciliation, backup, restore-verification
```

Aturan bisnis ada dalam domain service; route menangani auth, schema input dan response. Repository tidak boleh dipanggil frontend. Modul Finance memiliki permission dan DTO sendiri agar private detail tidak ikut terserialisasi pada response Sales.

## 5. Database shared dan isolasi

“Shared” ditafsirkan sebagai instance/database yang dipakai bersama aplikasi lain. Rilis awal melayani satu organisasi CRM dengan beberapa tim; bukan SaaS multitenant. Role aplikasi CRM tidak diberi akses ke schema aplikasi lain. Isolasi user bisnis diterapkan pada policy server dan query scope.

- Schema `crm` untuk domain, schema auth terpisah jika adapter membutuhkannya; migration harus menggunakan nama schema eksplisit.
- Role `crm_owner`/migrator untuk DDL, `crm_runtime` untuk DML terbatas, `crm_import` untuk staging/impor terkontrol, dan backup reader sesuai kebijakan DBA. Runtime bukan superuser, bukan pemilik semua schema, dan tidak memiliki CREATE/DROP.
- Role aplikasi tidak memiliki akses `public`/schema lain yang tidak diperlukan. Jangan mengubah privilege global yang dipakai aplikasi lain tanpa DBA; grant/revoke dibatasi objek CRM.
- Jangan mengandalkan `SET search_path`, session variables, session advisory lock, atau LISTEN/NOTIFY pada pooled runtime. Semua SQL menggunakan nama schema/ORM mapping eksplisit.
- Akses lintas team memakai `owner_id/team_id` yang diverifikasi dari sesi, bukan dari klaim request. Default deny; record yang tak boleh terlihat mengembalikan not-found yang aman.
- RLS bukan kontrol dasar MVP ini. Bila nanti beberapa organisasi berbeda berbagi tabel, wajib menambahkan tenant ID, composite foreign key, RLS dan pengujian tenant sebelum membuka tenant kedua; sekadar menambah filter frontend tidak cukup.

Hyperdrive tidak mendukung beberapa fitur session PostgreSQL termasuk advisory locks dan LISTEN/NOTIFY; jangan mendesain job berdasarkan fitur tersebut. [Batas fitur resmi](https://developers.cloudflare.com/hyperdrive/reference/supported-databases-and-features/).

## 6. Model relasi inti

```mermaid
erDiagram
  companies ||--o{ company_aliases : has
  companies o|--o{ contacts : employs
  companies o|--o{ leads : relates
  contacts o|--o{ leads : identifies
  leads o|--o{ outbound_prospects : links
  leads ||--o{ opportunities : qualifies
  leads ||--o{ ideation_items : inspires
  leads ||--o{ bd_items : develops
  opportunities o|--o{ ideation_items : links
  opportunities o|--o{ bd_items : links
  opportunities ||--o{ activities : tracks
  opportunities ||--o{ opportunity_events : records
  opportunities ||--o{ opportunity_products : interests
  opportunities o|--o| deals : converts
  leads ||--o{ document_requests : requests
  opportunities o|--o{ document_requests : context
  deals o|--o{ document_requests : context
  document_requests ||--o{ document_versions : delivers
  deals ||--|| admin_cases : requires
  admin_cases ||--o{ admin_items : checks
  deals ||--|| billing_plans : schedules
  billing_plans ||--o{ billing_installments : splits
  billing_installments ||--o{ invoices : bills
  invoices ||--o{ payment_allocations : settles
  payments ||--o{ payment_allocations : funds
  invoices ||--o{ settlement_adjustments : adjusts
  deals ||--o{ legacy_opening_receivables : carries
  legacy_opening_receivables ||--o{ opening_settlements : settles
  payments ||--o{ opening_settlements : funds
```

Hubungan opportunity→deal opsional untuk legacy import dan sebelum won; data baru mempunyai opportunity_id unik. Opportunity berasal satu lead; company/contact diproyeksikan melalui lead. Satu contact dapat terkait company, sementara lead individual dapat tidak mempunyai company. Minimal company atau contact diperlukan. Dokumen harus mempunyai lead dan sekurangnya satu konteks bisnis yang sah atau legacy exception; konteks opportunity/deal wajib merujuk lead yang sama.

## 7. Data dictionary

Semua mutable aggregate mempunyai UUID `id`, `created_at`, `updated_at`, `version bigint`, actor, serta archive state jika relevan. Table event memakai `occurred_at`, `recorded_at`, actor, source dan revisi, tanpa editable history yang menghilangkan kejadian awal.

| Entity | Field utama / constraint |
| --- | --- |
| `workspace_settings` | singleton, nama, business_timezone, currency default IDR, calendar_id, settings_version |
| `users`, `teams`, `team_members`, `roles`, `role_permissions`, `user_roles` | user identity, auth mapping, active, team scope, permission eksplisit; unknown PIC tidak membuat akun aktif |
| `companies` | code unik, legal/display name, normalized_name nonunique, industry_id, scale_id, address, city, domain opsional |
| `company_aliases` | company_id, alias, normalized alias, source, review status; alias tidak otomatis unik global |
| `contacts` | company_id nullable, name, authority_note, email/phone normalized, instagram/linkedin; raw input/provenance dipertahankan |
| `leads` | code unik, company_id/contact_id, source_id, source_taxonomy_version, channel_id, in_out, classification_origin, owner/team, entered_on, acquisition_notes, update_status; minimal satu identity |
| `outbound_campaigns`, `outbound_prospects` | campaign/list, lead_id nullable sebelum promote, source row, contact snapshot, attempts, result, next_follow_up; link promote unik pada prospect |
| `opportunities` | code unik, lead_id, project_title, period, owner/team, closer_id, funnel_group, stage_id, temperature, outcome, budget numeric nullable, currency, authority, needs, unmet_needs, timeline_text/target dates, meeting dates, requested/sent milestones, next_action/due, last_meaningful_activity_at, stage_entered_at, closed_at, loss_reason_id, handover status/date |
| `opportunity_products` | opportunity_id + product_id unique, preference/context; multiselect tidak disimpan comma-separated |
| `activities` | opportunity_id, deal_id opsional, type, summary, outcome_note, occurred_at, next action/task, actor; revision_of_id untuk koreksi |
| `opportunity_events` | opportunity_id, event_type, aggregate_version, before/after, reason, actor; unique aggregate/version |
| `handovers`, `interventions` | opportunity_id, from/to user/team/division, requested/accepted/completed, status, context, occurred_at, manager flag |
| `tasks` | related lead/opportunity/deal/request, owner, title, due_at/date, status, completed_at; optional activity link |
| `ideation_items` | lead_id, opportunity_id nullable, brief, product interests via join, estimated_budget_raw/normalized, assignee, requested/due/delivered, idea, work_status, sales_status_raw, deck_origin, outcome, notes |
| `bd_items` | lead_id, opportunity_id nullable, contact_id, category, assignee, action, work_status, occurred_on, next_follow_up |
| `document_requests` | lead_id, opportunity_id/deal_id nullable, type_id, request_kind_id, subject, notes, requester/assignee, requested_at/date, sent_at/date, status, sla_policy_version_id nullable, due_at/date, paused duration if policy allows, completed_by |
| `document_versions` | request_id, version_number unique per request, attachment_id/link, output_note, status, sent_at; previous_version_id |
| `attachments`, `attachment_links` | storage key, filename, byte_size, mime, SHA-256, scan_status, owner, visibility; entity relationship terverifikasi; URL legacy disimpan terpisah dari storage key |
| `deals` | code, opportunity_id unique nullable legacy, lead_id, company/contact snapshot, deal_on, owner/QL/CL/BD, currency, agreed_value, scope, location, planting_on nullable, tree/participant counts, duration_text, campaign/page flags, RAB, CSAT, category/reason, upsell flags/context, interventions, margin basis, bundled/random/ideation flags, status, amendment_version |
| `deal_items`, `deal_amendments`, `monitoring_schedules` | product variant, quantity/value per line; amendment reason/snapshot; monitoring due dates + status; total line values reconcile with agreed value |
| `admin_cases`, `admin_items` | unique deal_id, template_version, required/optional/NA, NA reason, status, due, owner, attachment evidence; RAB panel/notes/responses terpisah dari progress policy |
| `billing_plans`, `billing_installments` | unique plan per deal, draft/active/cancelled, term order, expected gross, currency, due_rule/date, original terms; total termin harus reconcile sebelum aktivasi |
| `invoices`, `invoice_lines` | installment_id, number/code unik, issued/due dates, currency, gross, status, original/replacement link, document evidence; draft bukan AR |
| `payments` | reference, received_on, amount numeric, currency, verification status, verified actor/time, evidence; source/reference duplicate warning |
| `payment_allocations` | payment_id, invoice_id, amount positive, allocation/reversal event link; alokasi hanya dari verified cash dengan currency cocok |
| `settlement_adjustments` | invoice_id, withholding/credit/debit type, amount, evidence, approval, reversal_of; belum disetujui tidak mengurangi outstanding |
| `legacy_opening_receivables`, `opening_settlements` | approved source/cutover balance per deal/customer/currency, due_on nullable, source evidence, approval, replacement status; settlement/reversal append-only pada saldo awal yang tidak direkonstruksi sebagai invoice |
| `collection_actions` | invoice_id, owner, estimated_payment_on, action, due, quality/status, completed_at; aging tidak memakai estimated date |
| `catalog_items`, `catalog_aliases` | product, sector, source, channel, reason, status labels; stable code, active flag, taxonomy_version, effective dates; type-specific validation |
| `sla_policy_versions`, `business_calendars`, `calendar_dates` | stage/doc rule, duration, unit, pause rules, weekend/holiday, timezone; effective/version; completed record retains version |
| `notifications`, `notification_preferences`, `outbox_events` | recipient, event_key, safe entity ref, unread/read; outbox attempt, available_at, lease, error summary; unique event-recipient |
| `audit_events` | actor, command/request ID, entity, action, safe before/after, reason, time, source; runtime append-only |
| `command_keys` | user_id, command_scope, idempotency_key, payload_hash, result_ref, committed_at; composite unique; bukan pengganti business uniqueness |
| `import_batches`, `import_rows`, `external_keys`, `review_issues` | source hash/sheet/row, raw payload restricted, normalized, decision, target ID, mapping version, resolver; single approved target per source identity |

`margin`, `authority`, `timeline`, serta beberapa legacy field tidak langsung dipaksa menjadi angka/date karena makna dan unitnya belum konsisten. Simpan raw/provenance; normalisasi hanya setelah aturan disepakati. Pilihan data baru menggunakan field terstruktur dan helper yang jelas.

## 8. Tipe data, constraint dan index

- PK UUID dihasilkan server; kode tampilan dari PostgreSQL sequence, gap diperbolehkan dan tidak mengandung informasi hak akses.
- Uang `numeric(18,2)`, currency ISO uppercase; API memakai decimal string (`"75000000.00"`). Nilai integer pohon/partisipan nonnegative, CSAT memakai skala yang disepakati, bukan asumsi skala dari satu contoh.
- Timestamp `timestamptz`, tanggal bisnis `date`; tidak mengonversi semua tanggal Excel ke waktu UTC arbitrer.
- Foreign key `RESTRICT` untuk financial/history-critical relation. Soft archive mempertahankan link; ledger memakai reversal.
- Unique: opportunity/deal link, deal/admin case, deal/billing plan, request/version number, command composite, notification event/recipient, import external key. Nama perusahaan nonunique.
- Constraint/check: lead identity ada; amount positif sesuai tipe; due date diperlukan sebelum invoice issued; reason diperlukan saat close/reverse/NA; stage/outcome canonical. Invariant lintas baris seperti total alokasi harus melalui transaksi row lock, bukan CHECK sederhana.
- Index awal: opportunity `(owner_id, outcome, stage_id, updated_at, id)`; team equivalents bila query membutuhkan; task `(owner_id,status,due_at,id)`; invoice `(status,due_on,id)`; request `(assignee_id,status,due_on,id)`; activity/event `(opportunity_id,occurred_at,id)`; notification `(recipient_id,read_at,created_at,id)`; setiap FK sering dijoin.
- Pencarian awal prefix/normalisasi dan PostgreSQL full text sesuai kebutuhan. `pg_trgm` opsional bila extension diizinkan; tanpa extension, gunakan prefix + bounded search, bukan memaksakan superuser.
- Cursor pagination stabil dengan `(updated_at,id)`; filter/sort whitelist; max page 100. Hindari N+1 dan query seluruh histori untuk tabel daftar.

Semua constraint ini menjadi migration nyata saat development. Potongan model pada dokumen bukan DDL produksi lengkap dan belum diterapkan ke shared DB.

## 9. Source of truth dan sinkronisasi

| Data | Pemilik | Konsumen |
| --- | --- | --- |
| Company/contact | Master acquisition | Leads, Potential, Ideation, BD; snapshot pada issued artifacts |
| Lead source/entry | Leads | Acquisition analytics dan opportunity provenance |
| Current opportunity status | Opportunity aggregate + event version | Potential, Tracking, dashboard |
| Aktivitas/histori | Append-only activities/events | Timeline, stagnant/last action projection |
| Ideation/BD status | Work item masing-masing | Potential menampilkan linked summaries |
| Document status/output | Request + versions | Potential, Deal, Admin linked evidence |
| Agreed commercial value | Deal + amendments | Billing draft, reports; issued invoice memiliki snapshot |
| AR balance | Issued invoice + approved legacy opening + verified ledger/adjustments | Piutang, finance report |

Tidak ada sinkronisasi salin-barisan Potential→Tracking→Potential. Kedua layar membaca aggregate dan event yang sama. Event asynchronous hanya dipakai untuk notifikasi, reminder dan laporan tambahan; konsistensi komersial/keuangan tidak bergantung pada event yang mungkin belum diproses.

Hyperdrive read caching dimatikan untuk seluruh koneksi MVP. Default caching dapat menghasilkan SELECT lama setelah write dan tidak otomatis di-invalidasi; hal itu berbahaya untuk session, permission, dan saldo. Pooling tetap diperoleh ketika caching off. [Perilaku cache dan read-after-write](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/). Response API private memakai `Cache-Control: no-store`; cache browser query per user dibersihkan saat logout/role change.

## 10. Transaksi utama

### 10.1 Promotion dan Tracking

```mermaid
sequenceDiagram
  participant UI
  participant API
  participant DB as PostgreSQL 16
  UI->>API: command + expectedVersion + idempotencyKey
  API->>API: Session, permission, schema validation
  API->>DB: BEGIN + claim command key
  API->>DB: SELECT aggregate FOR UPDATE
  API->>DB: Check version + transition guard
  API->>DB: Insert activity/event; update projection/version
  API->>DB: Insert audit + notification/outbox
  API->>DB: Save command result + COMMIT
  API-->>UI: canonical result + new version
  UI->>UI: update detail; invalidate affected lists
```

Promotion Outbound→Lead locks prospect; if linked, return existing lead. Ideation/BD→Potential locks work item; creating new versus linking existing is explicit, with unique command/external business relation. No broad uniqueness on lead_id for opportunities karena proyek ulang sah.

### 10.2 Won

1. Check session/scope, approval, command hash dan expected version.
2. Lock opportunity; pastikan outcome open, tidak ada active conversion/deal yang melanggar aturan.
3. Validate client, value, date, product/scope dan proof/waiver.
4. Insert deal + immutable agreed snapshot + line items; opportunity_id unique.
5. Insert satu admin case dan checklist dari template version, satu billing plan draft. Default satu draft installment dengan nominal penuh dapat disiapkan tetapi Finance harus mengonfirmasi terms sebelum issue.
6. Update opportunity outcome won + event/version + closed_at.
7. Insert audit, inbox recipient yang kecil/terbatas dan outbox untuk fanout; simpan command result; commit.

Seluruh langkah 2–7 dalam satu transaksi. Kegagalan membatalkan semua. `UNIQUE(opportunity_id)` dan child unique adalah perlindungan tambahan untuk concurrent click. Jika timeout setelah commit, status endpoint/retry dengan key yang sama mengembalikan hasil yang sudah ada.

Won bersifat terminal untuk aggregate opportunity. Deal dapat amended/cancelled melalui command terpisah yang mempertahankan ID dan sejarah; draft turunan dibatalkan sesuai guard, issued financial entries dikoreksi melalui Finance. Jalur reopen untuk lost/rejected/transferred tidak boleh dipakai pada won, sehingga tidak perlu menghapus relasi unik atau membuat conversion kedua.

### 10.3 Payment allocation / reversal

- Urutan lock konsisten: payment lalu invoice IDs terurut, kemudian allocation rows. Command yang melibatkan banyak payment mengurutkan payment IDs juga.
- Hanya verified payment bisa dialokasi; total alokasi aktif ≤ payment amount, dan allocated settlement pada invoice tidak melampaui sisa valid kecuali adjustment eksplisit yang disetujui.
- Hitung saldo di database/decimal library; jangan konversi `numeric` ke JS Number.
- Tambah ledger entries, audit dan notification dalam transaksi. Status partially_paid/paid merupakan projection dari ledger sah; read model harus bisa direbuild.
- Reversal adalah event baru terhubung original entry, bukan DELETE. Pelunasan sebelumnya yang dibatalkan mengembalikan outstanding dan status yang sesuai.
- Settlement saldo awal legacy memakai `opening_settlements` dengan payment_id dan opening_id, bukan invoice fiktif. Total penggunaan satu payment dihitung gabungan alokasi invoice dan opening; lock payment lebih dahulu lalu seluruh target dalam urutan deterministik. Replacement saldo awal dengan invoice asli menonaktifkan origin lama secara atomik setelah rekonsiliasi agar net AR tidak berubah atau dihitung ganda.
- Deadlock/serialization retry bounded (maksimal 2 retry dengan jitter) menggunakan command key sama. Tidak me-retry validasi, permission, atau konflik version tanpa interaksi pengguna.

## 11. API contract

API REST versioned `/api/v1`, auth `/api/auth/*`. Action domain memakai command endpoint agar guard tidak dapat dilewati lewat generic PATCH status. Semua response memakai projection sesuai permission.

| Method/path | Perilaku |
| --- | --- |
| `GET/POST /leads`, `GET/PATCH /leads/:id` | Directory, create dan master update |
| `POST /outbound/:id/promote` | Link/create All Leads idempotent |
| `GET/POST /opportunities` | List/create Potential; lead_id required |
| `POST /ideation/:id/promote`, `/bd/:id/promote` | Create opportunity atau link existing dengan mode eksplisit |
| `GET /opportunities/:id/timeline` | Cursor events/activity yang diizinkan |
| `POST /opportunities/:id/activities` | Activity + optional transition dalam satu transaksi |
| `POST /opportunities/:id/transition` | Change stage/outcome non-won dengan guard |
| `POST /opportunities/:id/won-proposals` | Buat usulan won |
| `POST /opportunities/:id/approve-won` | Atomic conversion authorized |
| `POST /opportunities/:id/handovers`, `/interventions` | Handover/intervensi beralasan |
| `GET/POST /document-requests` | Queue/request; referensi konteks tervalidasi |
| `POST /document-requests/:id/transition`, `/versions` | Review/revision/completion |
| `GET /deals`, `GET /deals/:id`, `POST /deals/:id/amendments` | Deal read dan amendment workflow |
| `GET /admin-cases`, `PATCH /admin-items/:id` | Checklist role-scoped dan expected version |
| `POST /billing-plans/:id/confirm`, `/invoices` | Terms dan invoice draft |
| `POST /invoices/:id/issue`, `/void` | Finance guard + evidence/reason |
| `POST /payments`, `POST /payments/:id/verify`, `/allocations` | Cash dan settlement; finance permission |
| `POST /allocations/:id/reverse` | Audited reversal |
| `POST /legacy-openings/:id/settlements`, `/replace` | Finance-only settlement/reconstruction dengan guard anti-double-count dan audit |
| `GET /receivables`, `POST /invoices/:id/collection-actions` | Balance/aging as-of dan next action |
| `GET /notifications`, `POST /notifications/:id/read` | Inbox current identity |
| `POST /attachments/init`, `/attachments/:id/finalize`, `GET /attachments/:id/download` | Quota/type/permission checked upload/download |
| `POST /imports`, `GET /imports/:id`, `POST /imports/:id/decisions` | Admin import job/status/review; execution awal oleh CLI operator |
| `GET /commands/:scope/:key` | Status/result milik aktor atau permission admin; tidak bocorkan key user lain |
| `GET /health/live`, `GET /health/ready` | Live ringan; ready internal memeriksa DB dengan rate cap |

Contoh command (data sintetis):

```json
{
  "expectedVersion": 12,
  "activity": {"type": "meeting", "summary": "Pembahasan proposal", "occurredAt": "2026-10-18T02:00:00Z"},
  "transition": {"stage": "negotiation", "temperature": "warm", "reason": "Klien meminta revisi scope"},
  "nextAction": {"title": "Kirim revisi", "dueOn": "2026-10-20"}
}
```

Header mutasi penting: `Idempotency-Key` UUID acak dan CSRF/origin protection. Simpan key dan payload hash; key sama dengan payload berbeda menghasilkan 409. Business uniqueness bertahan selamanya meskipun command cache kelak diarsipkan.

Error contract:

```json
{
  "error": {
    "code": "VERSION_CONFLICT",
    "message": "Data telah diperbarui. Tinjau versi terbaru.",
    "requestId": "req_example",
    "fieldErrors": {},
    "currentVersion": 13,
    "retryable": false
  }
}
```

Gunakan 401 session, 403 permission umum, 404 scoped record, 409 version/duplicate/invalid transition conflict, 422 field validation, 429 rate limit, 503 service dependency. Client hanya retry GET yang aman dengan backoff; mutasi penting memakai status/idempotency flow. Partial API errors tidak diubah menjadi array kosong atau saldo nol.

## 12. Autentikasi dan keamanan

- Dua portal `/login` dan `/admin/login` memakai satu identity store. Email/password utama melalui hash library dan invitation-only; Google opsional memakai state/PKCE/verified identity. Public sign-up dibatasi server. Route/email domain tidak memberi privilege.
- Admin membutuhkan `admin.access` + MFA/elevated session; enrollment/recovery, reauthentication, bootstrap dan last-admin guard sesuai [ADMINISTRATION](ADMINISTRATION.md). Hashing/MFA serta transactional auth email memerlukan runtime/provider budget yang tervalidasi.
- Session opaque server-side dengan cookie `HttpOnly`, `Secure`, `SameSite=Lax`, expiry/revocation. Nonaktif user harus menolak request berikutnya meski cookie masih ada. Session caching yang menunda pencabutan akses dimatikan/ditinjau ketat.
- CSRF/origin allowlist untuk cookie-auth write; CORS tidak wildcard; OAuth callback allowlist per environment, callback tidak ditangani SPA fallback.
- Query parameterized, schema validation server, whitelist field edit untuk mencegah mass assignment; field finansial tidak bisa diubah lewat endpoint Sales.
- Security headers CSP terukur, frame-ancestors, content type nosniff, referrer policy; sanitize rendered rich text/notes dan jangan inject HTML dari Excel.
- Export CSV melindungi formula injection (`=`, `+`, `-`, `@` pada field teks); nilai numeric typed tetap numeric saat export XLSX kelak.
- Secrets hanya server bindings; data produksi tidak dikopi ke preview/dev. Log request ID, latency, error code; jangan log note klien, nomor telepon, file content, token, atau password.
- Rate limiting pada login, search, upload, import dan mutation; payload limits dan pagination untuk mencegah CPU/memory spike.
- Seluruh aksi aplikasi dicatat: auth, read/search/filter, mutasi, file/export, admin/config dan job, termasuk failed/denied. Audit mutasi sukses atomik; kegagalan/penolakan dicatat terpisah dari transaksi rollback. Runtime hanya INSERT log/audit; retention/archive terotorisasi. Masking, durability dan anti-recursion sesuai ADMINISTRATION.

## 13. Attachment dan impor — Google Drive

Seluruh format berkas, dokumen, lampiran, ekspor dan arsip aplikasi menggunakan Google Drive. Tidak ada fallback disk/R2/S3. Bytes hanya transit sementara di memory server; metadata, hash SHA-256 dan Drive ID disimpan pada PostgreSQL. Download melewati session/role check dan disajikan sebagai attachment dengan nosniff, tanpa execution/active preview.

Default batas ukuran v0.1 10 MB, configurable sampai 20 MB. Server memakai OAuth owner, refresh token encrypted, root folder CRM dan subfolder per record. Tidak otomatis membagikan root kepada seluruh user. Folder existing memerlukan scope provider yang sesuai dan consent eksplisit. Secret tidak muncul pada GET/JSON/log/config diff.

Flow: validasi konteks/izin/ukuran → Google resumable upload → tulis metadata dan audit atomik. Jika metadata gagal tersimpan, object baru ditandai trash sebagai cleanup. Drive API runtime belum diuji live karena OAuth Client ID/Secret aplikasi belum diberikan. Koneksi Drive percakapan dipakai untuk handoff folder/dokumen, bukan untuk mengambil credential server.

Raw Excel migrasi harus diarsip ke Drive dengan hash dan provenance sebelum apply. Parsing/import awal tetap terkontrol operator; belum dijalankan pada build ini. Detail struktur folder dan setup ada pada [IMPLEMENTATION](IMPLEMENTATION.md).

## 14. Jobs, konsistensi dan SLA

Outbox ditulis bersama transaksi. Scheduled handler mengambil batch kecil menggunakan row lease dan `FOR UPDATE SKIP LOCKED`, commit lease singkat, proses lalu tandai hasil. Retry exponential backoff, max attempts usulan 5 lalu dead-letter/review. Consumer mempunyai dedupe key; delivery at-least-once tidak boleh membuat duplicate business action.

Reminder overdue berjalan batch periodik dengan cursor dan watermark; catch-up saat scheduler terlambat. Unique key `(entity_id, policy_version, threshold, recipient)` mencegah reminder berulang tak terkendali. Pembuatan notification dan mark outbox processed harus atomik saat keduanya berada pada DB yang sama. External side effect nantinya memakai provider idempotency bila tersedia.

Due date ditetapkan memakai policy/calendar version saat stage/request mulai. Simpan start, target, timezone dan policy version; calculator domain di-test untuk weekend/libur/same-day/year rollover. Aging dihitung on-read dari due date dan as-of, bukan angka yang ditambah setiap malam. Stagnant memakai aktivitas bermakna terakhir, stage age memakai stage_entered_at. Unknown/invalid input menghasilkan state unknown, bukan hijau.

MVP notification cukup inbox polling foreground 120 detik dan refetch setelah aksi/tab focus. Tidak memakai WebSocket atau database LISTEN untuk tahap awal. Notifikasi assignment langsung tersedia setelah commit walaupun tab penerima baru mengambilnya pada poll berikutnya.

## 15. Deployment, koneksi dan operasi

**Gate database existing:** DBA menyediakan host/port/database, TLS certificate mode, versi nyata (`server_version_num` 160000–169999), schema privilege, max connection yang dialokasikan, ukuran/storage, extension yang diizinkan, backup dan kebijakan jaringan. Credential tidak ditulis ke dokumen/repo. `localhost` pada laptop tidak dapat dijangkau langsung dari hosting cloud.

Cloudflare harus dapat menjangkau origin melalui jaringan yang diizinkan dan TLS yang valid. Jika shared provider hanya mengizinkan IP statis tertentu atau koneksi internal, uji opsi jaringan provider sebelum memilih Hyperdrive. Jangan membuka database tanpa batas atau mematikan TLS; alternatif backend dekat database dengan endpoint HTTPS dipilih bila jalur ini tidak memenuhi kebijakan jaringan/biaya.

Client `pg` dibuat pada request scope dan dibersihkan setelah selesai; Hyperdrive menangani pool origin. Jangan membangun pool global besar pada setiap isolate. Gunakan transaction pada satu client yang sama, timeout query usulan 5 detik untuk CRUD dan lock timeout pendek yang disetujui DBA. Batasi total origin connections sesuai alokasi shared host. [Contoh driver resmi](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-drivers-and-libraries/node-postgres/).

Routing deployment usulan memakai `assets.not_found_handling = single-page-application` dan `run_worker_first = ["/api/*"]`. API/auth/health harus mengembalikan JSON/status tepat dan tidak jatuh ke `index.html`. Bundle statis tidak memuat data pengguna; akses data selalu dari API. [Routing SPA resmi](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/).

Environment terpisah: local PostgreSQL 16 untuk development; staging DB/schema terisolasi dengan data sintetis; production shared schema CRM. Jangan arahkan preview branch ke production. Secrets: OAuth, session/auth secret, Hyperdrive binding, object storage binding; token deployment dibatasi scope.

CI: typecheck/lint → domain tests → integration PostgreSQL 16 → build Worker + asset → E2E critical → migration plan → deployment staging → production release setelah prosedur tim. Migration memakai direct connection migrator dengan exclusive migration execution, expand/contract dan kompatibilitas versi sebelumnya. Runtime tidak menjalankan DDL otomatis ketika start. Backup sebelum migration/cutover; rollback aplikasi hanya aman bila schema masih kompatibel.

## 16. Backup, observability dan pemulihan

- Target awal RPO 24 jam/RTO 8 jam pada PRD harus dinegosiasikan dengan provider; belum terbukti. Backup harian logical schema CRM dan file manifest ke lokasi terpisah/encrypted; gunakan snapshot provider jika tersedia.
- Backup schema di shared DB harus mencakup auth terkait, sequence, view, constraint, configuration dan ledger. Minta DBA memastikan custom format/export dan versi restore kompatibel; jangan dump seluruh database aplikasi lain.
- Retensi usulan backup 7 harian + 4 mingguan, tunduk kapasitas; audit keuangan mengikuti kebijakan perusahaan yang belum ditentukan. Jangan menjanjikan PITR bila host tidak menyediakannya.
- Restore drill ke environment terisolasi: user/session policy, FK, sequence next value, deal/admin/billing relation, invoice balance, attachment hash, permission. Session lama sebaiknya direvoke saat disaster recovery.
- Metrik: request latency/CPU/errors, query count/latency, origin connections, DB storage, outbox age/retry, failed imports, reminder lag, object storage usage dan quota. Alert tersedia pada dashboard operasional; external delivery menunggu integrasi yang disetujui.
- Health public tidak membocorkan DB host/versi/credential; detailed ready hanya operator. Provider log retention bukan pengganti audit database; keduanya punya tujuan berbeda.

## 17. Risiko dan keputusan teknis

| Risiko | Mitigasi / gate |
| --- | --- |
| DB shared tidak bisa diakses dari Workers | Connectivity spike sebelum build besar; gunakan backend jaringan yang sesuai bila perlu |
| Limit 10 ms CPU untuk auth/library | Benchmark di runtime deployed dengan data realistis; upgrade runtime/plan bila perlu |
| Quota database habis lebih dulu daripada request | Budget statement, stop idle polls, bounded jobs, alert; jangan menganggap 100k request = 100k query |
| Stale cache mencabut permission terlambat | Hyperdrive cache off, no-store API, session fresh dan active user check |
| Data lead/proyek salah merge | Candidate matching + review; stable ID dan external keys; tidak auto-merge nama |
| Deal/AR/checklist tidak konsisten | Atomic conversion, FK/unique, ledger lock dan reconciliation |
| File legacy tidak mempunyai URL sebenarnya | Extract relationship bila tersedia, simpan label unresolved; jangan invent link |
| Free hosting tidak punya SLA bisnis | Pilot dahulu; biaya/SLO produksi diputuskan berdasarkan bukti |
| Banyak dependensi UI menambah bundle/CPU | Route splitting, primitive seperlunya, tidak memuat Excel parser/chart pada initial bundle |

Dokumen ini tidak mengasumsikan PostgreSQL sudah online, provider storage sudah aktif, atau paket gratis pasti memadai. Keputusan final didasarkan gate konektivitas, benchmark, data reconciliation, dan kebutuhan operasional tim.

Jika tim memilih Vercel Pro, frontend SPA tetap dapat disajikan sebagai static build, sementara Hono/domain services diberi adapter untuk Vercel Functions dengan pooled PostgreSQL connection yang sesuai provider. Hyperdrive bindings dan R2 bindings dipisahkan di infrastructure adapter; object storage diakses lewat API S3-compatible bila diperlukan. Migrasi runtime ini memerlukan integration test session, transaksi dan connection budget ulang; tidak cukup hanya mengganti nama hosting pada konfigurasi.

## 18. Admin, action logs dan settings registry

[ADMINISTRATION.md](ADMINISTRATION.md) adalah kontrak FR-13–15. Console `/admin` berbeda dari dokumen `/deal-admin`. Tambahkan invitation, auth-native credential/MFA/recovery entities, action registry/logs, setting definition/version/override/draft/publication dan secret references ke model data. Hubungkan action_logs dengan audit_events melalui action_id; catalog/workflow/SLA existing tetap pemilik nilai, bukan disalin menjadi config JSON terpisah yang berpotensi berbeda.

Effective settings di-resolve dari system/workspace/team/user dengan schema/range/permission validation dan expected version. Publish menulis versi/effective date, audit dan invalidation event dalam transaksi. Historical policy mempertahankan version. Role change/last-admin guard memakai lock konsisten agar concurrent removal ditolak. Runtime tidak diberi DDL; secret tidak kembali lewat Configuration GET/diff/export.

Middleware menulis action log durable sesuai kontrak sebelum response, sedangkan business service menulis mutation audit dalam transaksi domain. Client-actions diberi source client, action allowlist, dan actor dari sesi; browser event bukan bukti transaksi server. Log reader/ingest tidak memicu recursion. Index log menggunakan timestamp/actor/module/target dan cursor; retensi/archive versioned menjaga biaya tanpa sampling aksi aplikasi otoritatif.
