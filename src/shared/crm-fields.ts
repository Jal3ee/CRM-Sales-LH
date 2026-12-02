export const CONTACT_STATUSES = [
  "Not contacted yet",
  "Contacted",
  "Connected",
  "No response",
  "Response",
];
export const OUTBOUND_STAGES = ["Awareness", "Interest", "Cold"];
export const FUNNELS = ["Prospect", "Decision"];
export const HANDOVER_STATUSES = ["Belum", "Partial", "Full"];
export const MEETING_TYPES = [
  "Initial Meeting",
  "Negotiation Meeting",
  "Follow-up",
  "Closing",
];
export const CITIES = [
  "Ambon",
  "Balikpapan",
  "Banda Aceh",
  "Bandar Lampung",
  "Bandung",
  "Banjarbaru",
  "Banjarmasin",
  "Batam",
  "Bekasi",
  "Bengkulu",
  "Bogor",
  "Cilegon",
  "Cimahi",
  "Cirebon",
  "Denpasar",
  "Depok",
  "Gorontalo",
  "Jakarta Barat",
  "Jakarta Pusat",
  "Jakarta Selatan",
  "Jakarta Timur",
  "Jakarta Utara",
  "Jambi",
  "Jayapura",
  "Kendari",
  "Kupang",
  "Magelang",
  "Makassar",
  "Malang",
  "Mamuju",
  "Manado",
  "Manokwari",
  "Mataram",
  "Medan",
  "Merauke",
  "Nabire",
  "Padang",
  "Palangka Raya",
  "Palembang",
  "Palu",
  "Pangkalpinang",
  "Pekanbaru",
  "Pontianak",
  "Samarinda",
  "Semarang",
  "Serang",
  "Sorong",
  "Surabaya",
  "Surakarta",
  "Tangerang",
  "Tangerang Selatan",
  "Tanjung Selor",
  "Tanjungpinang",
  "Ternate",
  "Tidore Kepulauan",
  "Wamena",
  "Yogyakarta",
];
export function normalizePhone(value: string) {
  let v = value.trim().replace(/[\s().-]/g, "");
  if (v.startsWith("0")) v = "+62" + v.slice(1);
  else if (v.startsWith("62")) v = "+" + v;
  else if (/^[1-9]\d{6,13}$/.test(v)) v = "+62" + v;
  return v;
}
export function formatIndonesianPhone(value: string) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("62")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = digits.slice(1);
  digits = digits.slice(0, 13);
  if (!digits) return "";
  const p1 = digits.slice(0, 3),
    p2 = digits.slice(3, 7),
    p3 = digits.slice(7, 13);
  return [p1, p2, p3].filter(Boolean).join("-");
}
export const validPhone = (v: string) => /^\+[1-9]\d{7,14}$/.test(v);
export function sourceDirection(source: string, mappings: string[]) {
  return Object.fromEntries(
    mappings.map((s) => {
      const at = s.lastIndexOf("|");
      return [s.slice(0, at).trim(), s.slice(at + 1).trim()];
    }),
  )[source];
}
export function isoWeek(date: string) {
  const d = new Date(date.slice(0, 10) + "T00:00:00Z");
  if (!Number.isFinite(d.getTime())) return "—";
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const year = d.getUTCFullYear();
  return `${year}-W${String(Math.ceil(((d.getTime() - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7)).padStart(2, "0")}`;
}
export const SQL_QUALIFIED_STAGES = [
  "Proposal Sent",
  "Negotiation",
  "LOI",
  "CS/MoU",
  "Deal",
] as const;

export type SqlQualificationSummary = {
  category: "SQL Accepted" | "SQL Submitted" | "SQL Rejected";
  submitted: boolean;
  accepted: boolean;
  punishmentTracker: boolean;
  managerConfirmed: boolean;
  leadConfirmed: boolean;
  checks: {
    funnelDecision: boolean;
    stageMinimumProposalSent: boolean;
    assignedSalesperson: boolean;
    sourceTagged: boolean;
    fieldsComplete: boolean;
    handoverAccepted: boolean;
    idealHealthAndSla: boolean;
  };
  missingFields: string[];
};

export type MandatoryChecklistItem = {
  key: string;
  label: string;
  tab: "identity" | "bant" | "plan";
  ok: boolean;
};

export function potentialMandatoryChecklist(input: {
  amount?: string | null;
  due_on?: string | null;
  dueOn?: string | null;
  data?: Record<string, any>;
}): {
  completed: number;
  total: number;
  pct: number;
  items: MandatoryChecklistItem[];
} {
  const d = input.data || {};
  const products = Array.isArray(d.products) ? d.products : [];
  const items: MandatoryChecklistItem[] = [
    {
      key: "products",
      label: "Produk (G)",
      tab: "identity",
      ok: products.length > 0,
    },
    {
      key: "contact",
      label: "PIC Client (H)",
      tab: "identity",
      ok: Boolean(String(d.contact || "").trim()),
    },
    {
      key: "phone",
      label: "WA / Email (I/J)",
      tab: "identity",
      ok: Boolean(
        String(d.phone || "").trim() || String(d.email || "").trim(),
      ),
    },
    {
      key: "amount",
      label: "Budget BANT (K)",
      tab: "bant",
      ok: Boolean(input.amount && Number(input.amount) > 0),
    },
    {
      key: "authority",
      label: "Authority (L)",
      tab: "bant",
      ok: Boolean(String(d.authority || "").trim()),
    },
    {
      key: "needs",
      label: "Needs (M)",
      tab: "bant",
      ok: Boolean(String(d.needs || "").trim()),
    },
    {
      key: "timeline",
      label: "Timeline (N)",
      tab: "bant",
      ok: Boolean(String(d.timeline || "").trim()),
    },
    {
      key: "nextAction",
      label: "Next Action (Z)",
      tab: "plan",
      ok: Boolean(String(d.nextAction || "").trim()),
    },
    {
      key: "dueOn",
      label: "Tgl Tindak Lanjut",
      tab: "plan",
      ok: Boolean(String(input.due_on || input.dueOn || d.dueOn || "").trim()),
    },
  ];
  const completed = items.filter((i) => i.ok).length;
  const total = items.length;
  return {
    completed,
    total,
    pct: Math.round((completed * 100) / total),
    items,
  };
}

export function evaluateSqlQualification(
  record: {
    status: string;
    outcome?: string;
    amount?: string | null;
    owner_id?: string | null;
    due_on?: string | null;
    handover_at?: string | null;
    sla_due_at?: string | null;
    data?: Record<string, any>;
    health?: { rotten?: boolean; stagnant?: boolean } | null;
  },
  leadSource?: string | null,
): SqlQualificationSummary {
  const d = record.data || {};
  const funnelDecision = String(d.funnel || "") === "Decision";
  const stageMinimumProposalSent =
    record.outcome === "won" ||
    (SQL_QUALIFIED_STAGES as readonly string[]).includes(record.status);
  const assignedSalesperson = Boolean(
    record.owner_id || d.closerId || d.closerName,
  );
  const sourceVal = String(leadSource || d.source || "Tagged").trim();
  const sourceTagged = Boolean(sourceVal);

  const missingFields: string[] = [];
  const products = Array.isArray(d.products) ? d.products : [];
  if (!products.length) missingFields.push("Produk (G)");
  if (!String(d.contact || "").trim()) missingFields.push("PIC Client (H)");
  if (!String(d.phone || "").trim() && !String(d.email || "").trim())
    missingFields.push("Kontak WA/Email (I/J)");
  if (!record.amount || Number(record.amount) <= 0)
    missingFields.push("Budget BANT (K)");
  if (!String(d.authority || "").trim())
    missingFields.push("Authority BANT (L)");
  if (!String(d.needs || "").trim()) missingFields.push("Needs BANT (M)");
  if (!String(d.timeline || "").trim())
    missingFields.push("Timeline BANT (N)");
  if (!String(d.nextAction || "").trim())
    missingFields.push("Next Action (Z)");

  const fieldsComplete = missingFields.length === 0;
  const handoverStatus = String(d.handoverStatus || "Belum");
  const handoverAccepted =
    ["Partial", "Full"].includes(handoverStatus) || Boolean(record.handover_at);

  const slaOverdue =
    record.outcome === "open" &&
    Boolean(record.sla_due_at && new Date(record.sla_due_at) < new Date());
  const isRotten = Boolean(record.health?.rotten);
  const idealHealthAndSla =
    !isRotten && !slaOverdue && fieldsComplete && Boolean(record.due_on);

  const submitted =
    record.outcome !== "rejected" &&
    (funnelDecision || handoverAccepted) &&
    stageMinimumProposalSent &&
    assignedSalesperson;

  const accepted = submitted && handoverAccepted;
  const punishmentTracker = submitted && !idealHealthAndSla;

  const category: SqlQualificationSummary["category"] = accepted
    ? "SQL Accepted"
    : submitted
      ? "SQL Submitted"
      : "SQL Rejected";

  return {
    category,
    submitted,
    accepted,
    punishmentTracker,
    managerConfirmed: Boolean(d.sqlManagerConfirmedAt),
    leadConfirmed: Boolean(d.sqlLeadConfirmedAt),
    checks: {
      funnelDecision,
      stageMinimumProposalSent,
      assignedSalesperson,
      sourceTagged,
      fieldsComplete,
      handoverAccepted,
      idealHealthAndSla,
    },
    missingFields,
  };
}
