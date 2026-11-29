import { CONTACT_STATUSES, OUTBOUND_STAGES } from "./crm-fields";
import type { ModuleKey } from "./permissions";
export type Field = {
  key: string;
  label: string;
  type?:
    | "text"
    | "email"
    | "date"
    | "number"
    | "textarea"
    | "select"
    | "lead"
    | "potential"
    | "deal"
    | "products";
  options?: string[];
  required?: boolean;
  placeholder?: string;
};
export type ModuleDefinition = {
  key: ModuleKey;
  label: string;
  eyebrow: string;
  description: string;
  singular: string;
  icon: string;
  statuses: string[];
  fields: Field[];
  primary: string;
};
const company: Field = {
  key: "company",
  label: "Perusahaan / organisasi",
  required: true,
  placeholder: "Nama perusahaan atau organisasi",
};
const title: Field = {
  key: "title",
  label: "Nama proyek / subjek",
  required: true,
};
const lead: Field = {
  key: "leadId",
  label: "Lead dari All Leads",
  type: "lead",
  required: true,
};
const notes: Field = { key: "notes", label: "Catatan", type: "textarea" };
const next: Field[] = [
  { key: "nextAction", label: "Tindak lanjut berikutnya" },
  { key: "dueOn", label: "Tanggal tindak lanjut", type: "date" },
];
const contact: Field[] = [
  { key: "contact", label: "PIC klien" },
  { key: "email", label: "Email klien", type: "email" },
  { key: "phone", label: "WhatsApp", placeholder: "+62…" },
];
export const STAGES = [
  "Pre-Meeting",
  "Initial Meeting",
  "Proposal Sent",
  "Negotiation",
  "LOI",
  "CS/MoU",
];
export const PRODUCTS = [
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
];
export const MODULES: ModuleDefinition[] = [
  {
    key: "leads",
    label: "All Leads",
    eyebrow: "AKUISISI",
    description: "Satu tempat untuk setiap hubungan baru.",
    singular: "lead",
    icon: "Building2",
    primary: "Tambah lead",
    statuses: [
      "Baru",
      "Approach",
      "Belum Balas",
      "Menubook",
      "Diskusi",
      "Archived",
    ],
    fields: [
      company,
      { key: "industry", label: "Industri", type: "select" },
      {
        key: "scale",
        label: "Skala",
        type: "select",
        options: ["Enterprise", "Mid Market", "SME/UMKM"],
      },
      { key: "city", label: "Kota", type: "select" },
      { key: "address", label: "Alamat", type: "textarea" },
      { key: "source", label: "Source awal", required: true, type: "select" },
      { key: "channel", label: "First channel", type: "select" },
      { key: "discovery", label: "Mengetahui kita dari" },
      notes,
    ],
  },
  {
    key: "outbound",
    label: "Outbound",
    eyebrow: "AKUISISI",
    description: "Bangun percakapan yang membuka peluang.",
    singular: "prospect",
    icon: "Send",
    primary: "Tambah prospect",
    statuses: OUTBOUND_STAGES,
    fields: [
      company,
      {
        key: "contactStatus",
        label: "Status kontak",
        type: "select",
        options: CONTACT_STATUSES,
        required: true,
      },
      {
        key: "linkedin",
        label: "LinkedIn",
        placeholder: "https://www.linkedin.com/in/...",
      },
      { key: "campaign", label: "Campaign / list" },
      ...contact,
      ...next,
      notes,
    ],
  },
  {
    key: "potential",
    label: "Potential",
    eyebrow: "PIPELINE",
    description: "Peluang yang layak dijaga, langkah demi langkah.",
    singular: "potential",
    icon: "Kanban",
    primary: "Buat Potential",
    statuses: STAGES,
    fields: [
      lead,
      title,
      {
        key: "funnel",
        label: "Funnel",
        type: "select",
        required: true,
      },
      { key: "products", label: "Produk yang diminati", type: "products" },
      { key: "amount", label: "Budget prakiraan (Rp)", type: "number" },
      {
        key: "temperature",
        label: "Intensity",
        required: true,
        type: "select",
        options: ["Cold", "Warm", "Hot"],
      },
      ...contact,
      { key: "authority", label: "Authority / pengambil keputusan" },
      { key: "needs", label: "Kebutuhan klien", type: "textarea" },
      { key: "timeline", label: "Timeline proyek" },
      ...next,
      notes,
    ],
  },
  {
    key: "tracking",
    label: "Leads Tracking",
    eyebrow: "PIPELINE",
    description: "Konteks percakapan dan tindakan selanjutnya.",
    singular: "aktivitas",
    icon: "ListChecks",
    primary: "Catat aktivitas",
    statuses: ["Terjadwal", "Selesai", "Menunggu"],
    fields: [
      {
        key: "opportunityId",
        label: "Potential",
        type: "potential",
        required: true,
      },
      title,
      {
        key: "activityType",
        label: "Jenis aktivitas",
        type: "select",
        options: ["Meeting", "Call", "WhatsApp", "Email", "Follow-up", "Note"],
      },
      { key: "occurredOn", label: "Tanggal aktivitas", type: "date" },
      {
        key: "stageUpdate",
        label: "Perbarui tahap Potential (opsional)",
        type: "text",
      },
      ...next,
      notes,
    ],
  },
  {
    key: "ideation",
    label: "Ideation",
    eyebrow: "KOLABORASI",
    description: "Ubah kebutuhan klien menjadi gagasan yang tepat.",
    singular: "ideation",
    icon: "Lightbulb",
    primary: "Buat ideation",
    statuses: [
      "Not Started",
      "In Progress",
      "Review",
      "Delivered",
      "Blocked",
      "Cancelled",
    ],
    fields: [
      lead,
      title,
      { key: "products", label: "Product interest", type: "products" },
      { key: "amount", label: "Prakiraan budget (Rp)", type: "number" },
      {
        key: "needs",
        label: "Brief / needs",
        type: "textarea",
        required: true,
      },
      { key: "idea", label: "Ide / solusi", type: "textarea" },
      ...next,
      notes,
    ],
  },
  {
    key: "bd",
    label: "Business Development",
    eyebrow: "KOLABORASI",
    description: "Rawat koneksi, temukan kolaborasi baru.",
    singular: "aktivitas BD",
    icon: "Handshake",
    primary: "Tambah aktivitas BD",
    statuses: [
      "Direct Prospect",
      "Approached",
      "Discussion",
      "Proposal",
      "Qualified",
      "Lost",
      "On Hold",
    ],
    fields: [
      lead,
      title,
      {
        key: "category",
        label: "Kategori",
        type: "select",
        options: ["Connector", "Inner Circle", "NGO/Komunitas"],
      },
      ...contact,
      { key: "instagram", label: "Instagram" },
      { key: "linkedin", label: "LinkedIn" },
      ...next,
      notes,
    ],
  },
  {
    key: "documents",
    label: "Request Documents",
    eyebrow: "KOLABORASI",
    description: "Setiap permintaan punya pemilik dan hasil yang jelas.",
    singular: "request dokumen",
    icon: "Files",
    primary: "Request dokumen",
    statuses: [
      "Backlog",
      "In Progress",
      "Internal Review",
      "External Review",
      "Waiting Client",
      "Revision Requested",
      "Completed",
      "Cancelled",
    ],
    fields: [
      {
        key: "opportunityId",
        label: "Potential",
        type: "potential",
        required: true,
      },
      title,
      {
        key: "documentType",
        label: "Jenis dokumen",
        type: "select",
        required: true,
        options: [
          "MoU",
          "Invoice",
          "Vendor Docs",
          "BAST/BAPP",
          "Panel Admin",
          "RAB",
          "Revenue",
          "CS",
          "Piutang",
          "Lainnya",
        ],
      },
      {
        key: "requestType",
        label: "Jenis request",
        type: "select",
        required: true,
        options: [
          "Request",
          "Generate",
          "Revisi",
          "Review Internal",
          "Review Eksternal",
          "Pengiriman",
          "Penandatanganan",
          "Draft",
        ],
      },
      { key: "dueOn", label: "Target selesai", type: "date" },
      notes,
    ],
  },
  {
    key: "deals",
    label: "Sales Deal",
    eyebrow: "DEAL & OPERASI",
    description: "Kesepakatan yang siap diwujudkan.",
    singular: "deal",
    icon: "BadgeCheck",
    primary: "Buka Potential",
    statuses: ["Active", "Amended", "Cancelled"],
    fields: [],
  },
  {
    key: "deal-admin",
    label: "Admin Dokumen",
    eyebrow: "DEAL & OPERASI",
    description: "Berkas lengkap, pekerjaan berikutnya lebih lancar.",
    singular: "kasus administrasi",
    icon: "ClipboardCheck",
    primary: "Lihat Sales Deal",
    statuses: ["Belum Lengkap", "Dalam Proses", "Lengkap"],
    fields: [],
  },
  {
    key: "receivables",
    label: "Piutang",
    eyebrow: "DEAL & OPERASI",
    description: "Tagihan, pelunasan, dan tindak lanjut yang terhubung.",
    singular: "tagihan",
    icon: "Wallet",
    primary: "Buat tagihan",
    statuses: ["Draft", "Issued", "Partially Paid", "Paid", "Void"],
    fields: [
      { key: "dealId", label: "Sales Deal", type: "deal", required: true },
      title,
      { key: "invoiceNumber", label: "Nomor invoice", required: true },
      {
        key: "amount",
        label: "Nilai tagihan (Rp)",
        type: "number",
        required: true,
      },
      {
        key: "dueOn",
        label: "Jatuh tempo kontraktual",
        type: "date",
        required: true,
      },
      notes,
    ],
  },
];
export const getModule = (key: string) => MODULES.find((m) => m.key === key);
export type User = {
  id: string;
  name: string;
  email: string;
  role: import("./permissions").Role;
  active: boolean;
  mfaEnabled: boolean;
  elevated: boolean;
  accountType?: "permanent" | "intern";
  mentorId?: string | null;
  accessExpiresAt?: string | null;
};
export type RecordItem = {
  health?: {
    stagnant_days: number;
    rotten_days: number;
    stagnant: boolean;
    rotten: boolean;
    stagnant_threshold: number;
    rotten_threshold: number;
    last_activity_at: string;
  } | null;
  id: string;
  code: string;
  type: ModuleKey;
  title: string;
  company: string;
  status: string;
  outcome: string;
  amount: string | null;
  owner_id: string;
  owner_name: string;
  lead_id: string | null;
  opportunity_id: string | null;
  deal_id: string | null;
  due_on: string | null;
  data: Record<string, unknown>;
  version: number;
  created_by: string;
  created_at: string;
  updated_at: string;
  balance?: string;
  settled?: string;
  entered_at?: string;
  entered_on?: string;
  entered_week?: string;
  entered_week_year?: number;
  stage_entered_at?: string | null;
  stage_sla_hours?: number | null;
  sla_due_at?: string | null;
  handover_at?: string | null;
  closed_at?: string | null;
  lost_at?: string | null;
  rejected_at?: string | null;
  archived_at?: string | null;
};
