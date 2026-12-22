import {
  CONTACT_STATUSES,
  OUTBOUND_STAGES,
  RECEIVABLE_TERMS,
  RECEIVABLE_LAG_STATUSES,
  RECEIVABLE_AGING_QUALITY,
  RECEIVABLE_MONTHS,
  JOB_LEVELS,
  AUTHORITY_LEVELS,
  TARGET_LOCATIONS,
  PRIMARY_NEEDS,
  BUDGET_STATUSES,
} from "./crm-fields";
import type { ModuleKey } from "./permissions";
export type Field = {
  key: string;
  label: string;
  type?:
    | "text"
    | "email"
    | "date"
    | "month"
    | "number"
    | "textarea"
    | "select"
    | "multiselect"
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
  label: "Company",
  required: true,
  placeholder: "Company or organization name",
};
const title: Field = {
  key: "title",
  label: "Project / Subject",
  required: true,
};
const lead: Field = {
  key: "leadId",
  label: "Lead",
  type: "lead",
  required: true,
};
const notes: Field = { key: "notes", label: "Notes", type: "textarea" };
const next: Field[] = [
  { key: "nextAction", label: "Next Action" },
  { key: "dueOn", label: "Follow-up Date", type: "date" },
];
const contact: Field[] = [
  { key: "contact", label: "Client PIC" },
  { key: "email", label: "Client Email", type: "email" },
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
    eyebrow: "ACQUISITION",
    description: "",
    singular: "lead",
    icon: "Building2",
    primary: "New Lead",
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
      {
        key: "leadType",
        label: "Lead Type",
        type: "select",
        options: [
          "Brand",
          "Company",
          "Individual",
          "Community",
          "NGO",
          "School / Univ",
          "Gov Institution",
        ],
      },
      {
        key: "segment",
        label: "Segment",
        type: "select",
        options: ["B2B", "B2C", "Community/Institution"],
      },
      { key: "industry", label: "Industry", type: "select" },
      {
        key: "scale",
        label: "Company Scale",
        type: "select",
        options: ["Enterprise", "Mid Market", "SME/UMKM"],
      },
      { key: "city", label: "City", type: "select" },
      {
        key: "contact",
        label: "Client PIC",
        placeholder: "e.g. Budi Santoso",
      },
      {
        key: "jobTitle",
        label: "PIC Role / Title",
        placeholder: "e.g. CSR Manager, HRD",
      },
      {
        key: "jobLevel",
        label: "Job Level",
        type: "select",
        options: [...JOB_LEVELS],
      },
      {
        key: "decisionMakerStatus",
        label: "Decision Maker Status",
        type: "select",
        options: ["Decision Maker", "PIC / User", "Influencer", "Unknown"],
      },
      {
        key: "decisionMakerName",
        label: "Decision Maker Name",
        placeholder: "If different from Client PIC",
      },
      { key: "phone", label: "WhatsApp", placeholder: "812-3456-7890" },
      {
        key: "email",
        label: "Client Email",
        type: "email",
        placeholder: "pic@company.com",
      },
      {
        key: "website",
        label: "Website / LinkedIn",
        placeholder: "https://company.com",
      },
      {
        key: "socialProfile",
        label: "Social / IG / LinkedIn",
        placeholder: "https://instagram.com/... or LinkedIn",
      },
      {
        key: "sourceType",
        label: "Source Type",
        type: "select",
        options: ["Paid", "Organic", "Referral", "Collaboration", "Outbound"],
      },
      { key: "source", label: "Original Source", required: true, type: "select" },
      { key: "channel", label: "Channel", type: "select" },
      {
        key: "campaignName",
        label: "Campaign Name",
        placeholder: "e.g. Q4 CSR Awareness",
      },
      {
        key: "landingAsset",
        label: "Landing Page / Form / Event",
        placeholder: "e.g. lynk.id/lindungihutan",
      },
      {
        key: "lifecycleStage",
        label: "Lifecycle Stage",
        type: "select",
        options: ["Lead", "MQL", "SQL", "Disqualified"],
      },
      {
        key: "mqlStatus",
        label: "MQL Status",
        type: "select",
        options: ["MQL", "Non-MQL", "Pending Review"],
      },
      { key: "mqlDate", label: "MQL Date", type: "date" },
      {
        key: "mqlReason",
        label: "MQL / Qualification Reason",
        placeholder: "Why qualified or pending",
      },
      {
        key: "disqualificationReason",
        label: "Disqualification Reason",
        placeholder: "Reason if disqualified",
      },
      {
        key: "leadPriority",
        label: "Lead Readiness",
        type: "select",
        options: ["Hot", "Warm", "Cold"],
      },
      {
        key: "primaryNeed",
        label: "Primary Need",
        type: "multiselect",
        options: [...PRIMARY_NEEDS],
      },
      {
        key: "programInterest",
        label: "Program Interest",
        type: "select",
        options: [
          "CorporaTree",
          "CollaboraTree",
          "SustainabiliTree",
          "EducaTree",
          "Green Buddy",
          "Campaigner",
          "Carbon Offset",
          "Other",
        ],
      },
      {
        key: "problemObjective",
        label: "Problem / Objective",
        type: "textarea",
        placeholder: "Client goals, campaign objective, or environmental target",
      },
      {
        key: "budgetStatus",
        label: "Budget Status",
        type: "select",
        options: ["Confirmed", "Budgeting", "Estimated", "Unknown"],
      },
      {
        key: "budgetRange",
        label: "Budget Range",
        type: "select",
        options: [
          "< Rp10 Juta",
          "Rp10-25 Juta",
          "Rp25-50 Juta",
          "Rp50-100 Juta",
          "Rp100-250 Juta",
          "> Rp250 Juta",
          "Unknown",
        ],
      },
      {
        key: "budgetNotes",
        label: "Budget Notes",
        placeholder: "Budget breakdown or approval status",
      },
      {
        key: "timeline",
        label: "Program Timeline (Month)",
        type: "month",
        placeholder: "Select target month",
      },
      {
        key: "expectedStartDate",
        label: "Expected Start Date",
        type: "date",
      },
      {
        key: "urgency",
        label: "Urgency",
        type: "select",
        options: ["High", "Medium", "Low", "Unknown"],
      },
      {
        key: "targetLocation",
        label: "Target Planting / Event Location",
        type: "multiselect",
        options: [...TARGET_LOCATIONS],
      },
      {
        key: "previousCsrExperience",
        label: "Previous CSR Experience",
        type: "select",
        options: ["Yes", "No", "First Time", "Unknown"],
      },
      {
        key: "plannedCollaboration",
        label: "Planned Collaboration / CSR Notes",
        type: "textarea",
        placeholder: "Past CSR type or collaboration plan",
      },
      {
        key: "routingDestination",
        label: "Handover Destination",
        type: "select",
        options: ["Sales", "Partnership", "Marketing"],
      },
      {
        key: "address",
        label: "Office Address",
        type: "textarea",
        placeholder: "Building, street, or district",
      },
      {
        key: "followUpNotes",
        label: "Follow-up & Chat Notes",
        type: "textarea",
        placeholder: "Summary of follow-ups or WhatsApp template notes",
      },
      notes,
    ],
  },
  {
    key: "outbound",
    label: "Outbound",
    eyebrow: "ACQUISITION",
    description: "",
    singular: "prospect",
    icon: "Send",
    primary: "New Prospect",
    statuses: OUTBOUND_STAGES,
    fields: [
      company,
      { key: "industry", label: "Industry", type: "select" },
      {
        key: "scale",
        label: "Company Scale",
        type: "select",
        options: ["Enterprise", "Mid Market", "SME/UMKM"],
      },
      { key: "city", label: "City", type: "select" },
      {
        key: "contact",
        label: "Client PIC",
        placeholder: "e.g. Budi Santoso",
      },
      {
        key: "jobTitle",
        label: "PIC Role / Title",
        placeholder: "e.g. CSR Manager, HRD",
      },
      {
        key: "jobLevel",
        label: "Job Level",
        type: "select",
        options: [...JOB_LEVELS],
      },
      { key: "phone", label: "WhatsApp", placeholder: "812-3456-7890" },
      {
        key: "email",
        label: "Client Email",
        type: "email",
        placeholder: "pic@company.com",
      },
      {
        key: "linkedin",
        label: "LinkedIn",
        placeholder: "https://www.linkedin.com/in/...",
      },
      {
        key: "targetLocation",
        label: "Target Location",
        type: "multiselect",
        options: [...TARGET_LOCATIONS],
      },
      { key: "campaign", label: "Campaign / List" },
      {
        key: "contactStatus",
        label: "Contact Status",
        type: "select",
        options: CONTACT_STATUSES,
        required: true,
      },
      ...next,
      notes,
    ],
  },
  {
    key: "potential",
    label: "Potential",
    eyebrow: "PIPELINE",
    description: "",
    singular: "potential",
    icon: "Kanban",
    primary: "New Potential",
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
      { key: "products", label: "Products", type: "products" },
      { key: "amount", label: "Estimated Budget (Rp)", type: "number" },
      {
        key: "budgetStatus",
        label: "Budget Status",
        type: "select",
        options: [...BUDGET_STATUSES],
      },
      {
        key: "temperature",
        label: "Intensity",
        required: true,
        type: "select",
        options: ["Cold", "Warm", "Hot"],
      },
      {
        key: "authority",
        label: "Authority Role (Decision Maker)",
        type: "select",
        options: [...AUTHORITY_LEVELS],
      },
      {
        key: "jobLevel",
        label: "Authority Job Level",
        type: "select",
        options: [...JOB_LEVELS],
      },
      {
        key: "needs",
        label: "Client Needs",
        type: "multiselect",
        options: [...PRIMARY_NEEDS],
      },
      {
        key: "needsNotes",
        label: "Needs Detail / Brief",
        type: "textarea",
        placeholder: "Specific goals, participant count, or requirements",
      },
      {
        key: "timeline",
        label: "Project Timeline (Month)",
        type: "month",
      },
      {
        key: "targetLocation",
        label: "Target Location",
        type: "multiselect",
        options: [...TARGET_LOCATIONS],
      },
      ...next,
      notes,
    ],
  },
  {
    key: "tracking",
    label: "Leads Tracking",
    eyebrow: "PIPELINE",
    description: "",
    singular: "activity",
    icon: "ListChecks",
    primary: "Log Activity",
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
        label: "Activity Type",
        type: "select",
        options: ["Meeting", "Call", "WhatsApp", "Email", "Follow-up", "Note"],
      },
      { key: "occurredOn", label: "Activity Date", type: "date" },
      {
        key: "stageUpdate",
        label: "Update Potential Stage",
        type: "text",
      },
      ...next,
      notes,
    ],
  },
  {
    key: "ideation",
    label: "Ideation",
    eyebrow: "COLLABORATION",
    description: "",
    singular: "ideation",
    icon: "Lightbulb",
    primary: "New Ideation",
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
      { key: "products", label: "Products", type: "products" },
      { key: "amount", label: "Estimated Budget (Rp)", type: "number" },
      {
        key: "needs",
        label: "Brief / Needs",
        type: "multiselect",
        options: [...PRIMARY_NEEDS],
        required: true,
      },
      {
        key: "needsNotes",
        label: "Brief Details",
        type: "textarea",
        placeholder: "Detailed brief, goals, or scope",
      },
      {
        key: "timeline",
        label: "Target Timeline (Month)",
        type: "month",
      },
      {
        key: "targetLocation",
        label: "Target Location",
        type: "multiselect",
        options: [...TARGET_LOCATIONS],
      },
      { key: "idea", label: "Proposed Concept", type: "textarea" },
      ...next,
      notes,
    ],
  },
  {
    key: "bd",
    label: "Business Development",
    eyebrow: "COLLABORATION",
    description: "",
    singular: "BD record",
    icon: "Handshake",
    primary: "New BD Record",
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
        label: "Category",
        type: "select",
        options: ["Connector", "Inner Circle", "NGO/Komunitas"],
      },
      ...contact,
      {
        key: "jobLevel",
        label: "Job Level",
        type: "select",
        options: [...JOB_LEVELS],
      },
      {
        key: "targetLocation",
        label: "Target Location",
        type: "multiselect",
        options: [...TARGET_LOCATIONS],
      },
      { key: "instagram", label: "Instagram" },
      { key: "linkedin", label: "LinkedIn" },
      ...next,
      notes,
    ],
  },
  {
    key: "documents",
    label: "Document Requests",
    eyebrow: "COLLABORATION",
    description: "",
    singular: "document request",
    icon: "Files",
    primary: "New Request",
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
      lead,
      {
        key: "documentType",
        label: "Document Type",
        type: "select",
        required: true,
        options: [
          "MoU",
          "Invoice",
          "RAB",
          "Revenue",
          "CS",
          "Panel Admin",
          "Vendor Docs",
          "BAST/BAPP",
          "Piutang",
          "Lainnya",
        ],
      },
      {
        key: "requestType",
        label: "Request Type",
        type: "select",
        required: true,
      },
      {
        key: "requestedOn",
        label: "Request Date",
        type: "date",
        required: true,
      },
      {
        key: "sentOn",
        label: "Admin Sent Date",
        type: "date",
      },
      { key: "dueOn", label: "SLA Due Date", type: "date" },
      notes,
    ],
  },
  {
    key: "deals",
    label: "Sales Deals",
    eyebrow: "DEALS & FINANCE",
    description: "",
    singular: "deal",
    icon: "BadgeCheck",
    primary: "Open Potential",
    statuses: ["Active", "Amended", "Cancelled"],
    fields: [],
  },
  {
    key: "deal-admin",
    label: "Deal Admin",
    eyebrow: "DEALS & FINANCE",
    description: "",
    singular: "admin case",
    icon: "ClipboardCheck",
    primary: "View Sales Deals",
    statuses: ["Belum Lengkap", "Dalam Proses", "Lengkap"],
    fields: [],
  },
  {
    key: "receivables",
    label: "Receivables",
    eyebrow: "DEALS & FINANCE",
    description: "",
    singular: "invoice",
    icon: "Wallet",
    primary: "New Invoice",
    statuses: ["Draft", "Issued", "Partially Paid", "Paid", "Void"],
    fields: [
      { key: "dealId", label: "Sales Deal", type: "deal", required: true },
      title,
      { key: "invoiceNumber", label: "Invoice Number", required: true },
      {
        key: "plantingId",
        label: "Planting ID",
        placeholder: "e.g. TNM-2026-001",
      },
      { key: "plantingDate", label: "Planting Date", type: "date" },
      {
        key: "paymentTerm",
        label: "Payment Term",
        type: "select",
        options: [...RECEIVABLE_TERMS],
      },
      {
        key: "receivableLabel",
        label: "Installment / Label",
        placeholder: "e.g. Term 1, Term 2, Full",
      },
      {
        key: "amount",
        label: "Project / Invoice Value (Rp)",
        type: "number",
        required: true,
      },
      {
        key: "taxAmount",
        label: "Tax / PPh 23 (Rp)",
        type: "number",
        placeholder: "Rp 0",
      },
      {
        key: "dueOn",
        label: "Estimated Payment / Due Date",
        type: "date",
        required: true,
      },
      {
        key: "paymentMonth",
        label: "Payment Month",
        type: "select",
        options: [...RECEIVABLE_MONTHS],
      },
      {
        key: "lagStatus",
        label: "Payment Lag Status",
        type: "select",
        options: [...RECEIVABLE_LAG_STATUSES],
      },
      {
        key: "agingActionQuality",
        label: "Aging Action Status",
        type: "select",
        options: [...RECEIVABLE_AGING_QUALITY],
      },
      { key: "nextAction", label: "Collection Next Action" },
      {
        key: "notes",
        label: "Collection Log & Blockers",
        type: "textarea",
      },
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
