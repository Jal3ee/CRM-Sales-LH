import { CITIES, FUNNELS } from "./crm-fields";
import { z } from "zod";
import reference from "./master-reference.json";
export const SETTING_GROUPS = [
  "General",
  "Keamanan",
  "Pipeline",
  "Master Data",
  "SLA & Kalender",
  "Dokumen",
  "Keuangan",
  "Notifikasi",
  "Tampilan",
  "Laporan",
  "Impor",
  "Logs",
  "Integrasi",
  "Operasional",
] as const;
export type SettingDefinition = {
  key: string;
  label: string;
  description: string;
  group: (typeof SETTING_GROUPS)[number];
  schema: z.ZodType;
  defaultValue: unknown;
  kind: "text" | "number" | "boolean" | "list" | "select";
  options?: string[];
};
const str = z.string().trim().min(1).max(200),
  list = z
    .array(z.string().trim().min(1).max(120))
    .min(1)
    .max(150)
    .refine((v) => new Set(v).size === v.length, "Pilihan harus unik.");
export const SETTINGS: SettingDefinition[] = [
  {
    key: "pipeline.stagnantDays",
    label: "Stagnant days",
    description:
      "Peringatan setelah Potential berada di stage yang sama selama jumlah hari ini (24 jam per hari).",
    group: "Pipeline",
    schema: z.number().int().min(1).max(365),
    defaultValue: 7,
    kind: "number",
  },
  {
    key: "pipeline.rottenDays",
    label: "Rotten days",
    description:
      "Peringatan tanpa aktivitas client tercatat. Aktivitas Tracking, meeting selesai, atau proposal terkirim mereset hitungan; edit administratif tidak.",
    group: "Pipeline",
    schema: z.number().int().min(1).max(365),
    defaultValue: 14,
    kind: "number",
  },
  {
    key: "master.cities",
    label: "Kota",
    description:
      "Katalog kota operasional. Tambahkan kota atau kabupaten yang dilayani sebelum dipilih pada All Leads.",
    group: "Master Data",
    schema: z
      .array(str)
      .min(1)
      .max(800)
      .refine((v) => new Set(v).size === v.length, "Kota harus unik."),
    defaultValue: CITIES,
    kind: "list",
  },
  {
    key: "master.funnels",
    label: "Funnel",
    description: "Klasifikasi funnel terpisah dari stage dan intensity.",
    group: "Master Data",
    schema: list,
    defaultValue: FUNNELS,
    kind: "list",
  },
  {
    key: "master.sourceDirections",
    label: "Pemetaan Source ke In/Out",
    description:
      "Satu baris Source|Inbound, Source|Outbound, atau Source|Retensi. Source baru wajib dipetakan sebelum digunakan.",
    group: "Master Data",
    schema: z
      .array(
        z
          .string()
          .max(200)
          .regex(/^.+\|(Inbound|Outbound|Retensi)$/),
      )
      .max(200)
      .refine(
        (v) =>
          new Set(v.map((s) => s.slice(0, s.lastIndexOf("|")).trim())).size ===
          v.length,
        "Sumber pemetaan harus unik.",
      ),
    defaultValue: [
      ...new Set([
        ...reference["Source awal"],
        ...reference["Source Q4"],
        "Outbound",
        "Referral Client",
        "Referral Tim LH",
        "LinkedIn B2B",
        "Meta Ads",
        "Lead Magnet",
        "Event",
        "Omni",
        "Sign In CSR",
        "Sign In Colla",
        "BD Outbound",
      ]),
    ].map(
      (s) =>
        `${s}|${/outbound|LinkedIn B2B/i.test(s) ? "Outbound" : /retensi/i.test(s) ? "Retensi" : "Inbound"}`,
    ),
    kind: "list",
  },

  ...[
    "preMeeting",
    "initialMeeting",
    "proposal",
    "negotiation",
    "loi",
    "contract",
    "defaultStage",
  ].map((key, i) => ({
    key: `sla.${key}Hours`,
    label: `SLA ${["Pre-Meeting", "Initial Meeting", "Proposal Sent", "Negotiation", "LOI", "CS/MoU", "tahap lainnya"][i]} (jam)`,
    description:
      "Jam kalender sejak masuk tahap. Perubahan berlaku untuk perpindahan tahap berikutnya.",
    group: "SLA & Kalender" as const,
    schema: z.number().int().min(1).max(2160),
    defaultValue: 72,
    kind: "number" as const,
  })),
  {
    key: "master.channels",
    label: "Kanal pertama",
    description: "Pilihan kanal akuisisi. Nilai historis tetap tersimpan.",
    group: "Master Data",
    schema: list,
    defaultValue: [
      "WhatsApp",
      "Email",
      "LinkedIn",
      "Instagram",
      "Website",
      "Event",
      "Telepon",
      "Referral",
      "Lainnya",
    ],
    kind: "list",
  },
  {
    key: "master.industries",
    label: "Industri",
    description:
      "Pilihan industri dari Configuration sumber; dapat dipelihara sebagai master.",
    group: "Master Data",
    schema: list,
    defaultValue: reference.Sector,
    kind: "list",
  },
  {
    key: "master.lossReasons",
    label: "Alasan lost / rejected",
    description: "Kategori sumber ditambah alasan umum; konteks tetap wajib.",
    group: "Master Data",
    schema: list,
    defaultValue: [
      ...reference["Status Reject"],
      "Budget belum tersedia",
      "Kebutuhan tidak sesuai",
      "Timeline berubah",
      "Tidak ada respons",
      "Memilih vendor lain",
      "Tidak memenuhi kriteria",
      "Lainnya",
    ],
    kind: "list",
  },
  {
    key: "operations.dailyBackup",
    label: "Backup harian",
    description:
      "Backup terenkripsi ke Google Drive, dijalankan scheduler lokal dan catch-up server.",
    group: "Operasional",
    schema: z.boolean(),
    defaultValue: true,
    kind: "boolean",
  },
  {
    key: "operations.backupHour",
    label: "Jam backup harian",
    description:
      "Jam 0–23 pada zona waktu workspace. Saat jadwal terlewat, server melakukan catch-up.",
    group: "Operasional",
    schema: z.number().int().min(0).max(23),
    defaultValue: 3,
    kind: "number",
  },
  {
    key: "workspace.name",
    label: "Nama workspace",
    description: "Ditampilkan pada navigasi dan laporan.",
    group: "General",
    schema: str,
    defaultValue: "CRM Sales LH",
    kind: "text",
  },
  {
    key: "workspace.timezone",
    label: "Zona waktu",
    description: "Tanggal bisnis dan pengingat tim.",
    group: "General",
    schema: z.enum(["Asia/Makassar", "Asia/Jakarta", "Asia/Jayapura"]),
    defaultValue: "Asia/Makassar",
    kind: "select",
    options: ["Asia/Makassar", "Asia/Jakarta", "Asia/Jayapura"],
  },
  {
    key: "auth.userIdleMinutes",
    label: "Sesi user idle (menit)",
    description: "Sesi berakhir setelah tidak aktif.",
    group: "Keamanan",
    schema: z.number().int().min(5).max(120),
    defaultValue: 30,
    kind: "number",
  },
  {
    key: "auth.adminIdleMinutes",
    label: "Sesi console idle (menit)",
    description: "Batas lebih singkat untuk akses console.",
    group: "Keamanan",
    schema: z.number().int().min(5).max(30),
    defaultValue: 15,
    kind: "number",
  },
  {
    key: "auth.maxFailedAttempts",
    label: "Batas login gagal / 15 menit",
    description: "Cooldown per identitas login.",
    group: "Keamanan",
    schema: z.number().int().min(3).max(10),
    defaultValue: 5,
    kind: "number",
  },
  {
    key: "pipeline.stages",
    label: "Tahap pipeline",
    description: "Urutan tahap aktif. Riwayat stage lama dipertahankan.",
    group: "Pipeline",
    schema: list.refine(
      (v) =>
        !v.some((s) =>
          ["deal", "lost deal", "rejected"].includes(s.trim().toLowerCase()),
        ),
      "Tahap terminal dikelola oleh alur Deal/Lost/Rejected.",
    ),
    defaultValue: [
      "Pre-Meeting",
      "Initial Meeting",
      "Proposal Sent",
      "Negotiation",
      "LOI",
      "CS/MoU",
    ],
    kind: "list",
  },
  {
    key: "master.products",
    label: "Produk",
    description: "Pilihan produk untuk kebutuhan dan deal.",
    group: "Master Data",
    schema: list,
    defaultValue: [
      "CorporaTree",
      "CollabolaTree",
      "Imbangi for B2B",
      "SustainabiliTree",
      "EducaTree",
      "Gabung Aksi",
      "PublicaTree",
      "CSR Lite",
      "Service Prototype",
      "Additional Request",
      "New Star",
      "Reff Claim",
    ],
    kind: "list",
  },
  {
    key: "master.sources",
    label: "Source akuisisi",
    description: "Klasifikasi sumber untuk lead baru.",
    group: "Master Data",
    schema: list,
    defaultValue: [
      ...new Set([
        ...reference["Source awal"],
        ...reference["Source Q4"],
        "Outbound",
        "Referral Client",
        "Referral Tim LH",
        "LinkedIn B2B",
        "Meta Ads",
        "Lead Magnet",
        "Event",
        "Omni",
        "Sign In CSR",
        "Sign In Colla",
        "BD Outbound",
      ]),
    ],
    kind: "list",
  },
  {
    key: "sla.stagnantDays",
    label: "Stagnant setelah (hari)",
    description: "Hari sejak aktivitas bermakna terakhir.",
    group: "SLA & Kalender",
    schema: z.number().int().min(1).max(90),
    defaultValue: 14,
    kind: "number",
  },
  {
    key: "calendar.holidays",
    label: "Hari libur (YYYY-MM-DD)",
    description: "Digunakan sebagai kalender kerja referensi.",
    group: "SLA & Kalender",
    schema: z.array(z.iso.date()).max(366),
    defaultValue: [],
    kind: "list",
  },
  {
    key: "documents.requiredChecklist",
    label: "Checklist wajib default",
    description: "Disalin menjadi snapshot saat deal dibuat.",
    group: "Dokumen",
    schema: list,
    defaultValue: ["MoU tertandatangani", "Quotation", "Invoice", "BAST"],
    kind: "list",
  },
  {
    key: "files.maxUploadMB",
    label: "Batas ukuran file (MB)",
    description: "Semua format disimpan di Google Drive, tanpa preview aktif.",
    group: "Dokumen",
    schema: z.number().int().min(1).max(20),
    defaultValue: 10,
    kind: "number",
  },
  {
    key: "finance.invoicePrefix",
    label: "Prefix invoice",
    description: "Default saat membuat nomor invoice baru; nomor tetap unik.",
    group: "Keuangan",
    schema: str,
    defaultValue: "INV-LH",
    kind: "text",
  },
  {
    key: "finance.defaultTermDays",
    label: "Termin default (hari)",
    description: "Saran jatuh tempo; tanggal kontraktual tetap dikonfirmasi.",
    group: "Keuangan",
    schema: z.number().int().min(0).max(180),
    defaultValue: 30,
    kind: "number",
  },
  {
    key: "notifications.enabled",
    label: "Notifikasi dalam aplikasi",
    description: "Aktivitas dan assignment; log keamanan tetap aktif.",
    group: "Notifikasi",
    schema: z.boolean(),
    defaultValue: true,
    kind: "boolean",
  },
  {
    key: "notifications.fonnteEnabled",
    label: "Daily Digest WhatsApp (Fonnte)",
    description:
      "Kirim pengingat harian Potential jatuh tempo, Stagnant/Rotten, dan SLA lewat WhatsApp Fonnte (otomatis melewati Legacy Review).",
    group: "Notifikasi",
    schema: z.boolean(),
    defaultValue: false,
    kind: "boolean",
  },
  {
    key: "notifications.fonnteTarget",
    label: "Nomor / Group ID Target Fonnte",
    description:
      "Nomor WA (mis. 6281234567890) atau Group ID Fonnte (mis. 120363...@g.us). Bisa beberapa nomor dipisahkan koma.",
    group: "Notifikasi",
    schema: z.string().trim().max(500),
    defaultValue: "",
    kind: "text",
  },
  {
    key: "notifications.digestHour",
    label: "Jam kirim Daily Digest (0–23)",
    description:
      "Jam pengiriman otomatis Daily Digest WhatsApp setiap hari sesuai zona waktu workspace.",
    group: "Notifikasi",
    schema: z.number().int().min(0).max(23),
    defaultValue: 8,
    kind: "number",
  },
  {
    key: "appearance.defaultTheme",
    label: "Tema default",
    description: "User dapat mengubah preferensi pribadi dari profil.",
    group: "Tampilan",
    schema: z.enum(["light", "dark", "system"]),
    defaultValue: "system",
    kind: "select",
    options: ["light", "dark", "system"],
  },
  {
    key: "reports.defaultDays",
    label: "Rentang laporan default (hari)",
    description: "Rentang awal untuk laporan dan activity logs.",
    group: "Laporan",
    schema: z.number().int().min(7).max(365),
    defaultValue: 30,
    kind: "number",
  },
  {
    key: "imports.batchSize",
    label: "Ukuran batch impor",
    description: "Batas batch tervalidasi untuk operator impor.",
    group: "Impor",
    schema: z.number().int().min(10).max(200),
    defaultValue: 50,
    kind: "number",
  },
  {
    key: "logs.archiveAfterDays",
    label: "Target arsip log (hari)",
    description:
      "Target retensi; tidak menghapus log tanpa job arsip terverifikasi ke Drive.",
    group: "Logs",
    schema: z.number().int().min(90).max(3650),
    defaultValue: 365,
    kind: "number",
  },
  {
    key: "integrations.storage",
    label: "Penyimpanan berkas",
    description: "Kebijakan workspace: hanya Google Drive.",
    group: "Integrasi",
    schema: z.literal("Google Drive"),
    defaultValue: "Google Drive",
    kind: "select",
    options: ["Google Drive"],
  },
  {
    key: "operations.maintenance",
    label: "Mode maintenance",
    description:
      "Akses console tetap tersedia; user lain mendapat halaman pemeliharaan.",
    group: "Operasional",
    schema: z.boolean(),
    defaultValue: false,
    kind: "boolean",
  },
];
