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
export function isoWeekMonday(weekKey: string): Date | null {
  const m = /^(\d{4})-W(\d{2})$/.exec(String(weekKey || "").trim());
  if (!m) return null;
  const year = Number(m[1]);
  const week = Number(m[2]);
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const dow = jan4.getUTCDay() || 7;
  const mondayW1 = Date.UTC(year, 0, 4 - (dow - 1));
  return new Date(mondayW1 + (week - 1) * 7 * 86400000);
}
export function shiftIsoWeek(weekKey: string, offset: number): string {
  const mon = isoWeekMonday(weekKey);
  if (!mon) return weekKey;
  const target = new Date(mon.getTime() + offset * 7 * 86400000);
  return isoWeek(target.toISOString());
}
export function formatIsoWeekRange(weekKey: string): string {
  const mon = isoWeekMonday(weekKey);
  if (!mon) return "";
  const sun = new Date(mon.getTime() + 6 * 86400000);
  const fmt = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  return `${fmt.format(mon)} – ${fmt.format(sun)}`;
}
export type PotentialWeeklyActionSlot = {
  week: string;
  offset: number;
  stepLabel: string;
  dateRange: string;
  value: string;
  isNextWeek: boolean;
  isRequired: boolean;
};
export function buildPotentialNextActionWeeks(input: {
  enteredAt?: string | null;
  outcome?: string | null;
  archivedAt?: string | null;
  status?: string | null;
  closedAt?: string | null;
  lostAt?: string | null;
  rejectedAt?: string | null;
  updatedAt?: string | null;
  existingWeekly?: Record<string, any> | null;
  fallbackNextAction?: string | null;
  nowDate?: string;
}): {
  entryWeek: string;
  startWeek: string;
  requiredWeek: string | null;
  requiredWeeks: string[];
  maxWeek: string;
  isActive: boolean;
  slots: PotentialWeeklyActionSlot[];
} {
  const todayStr =
    input.nowDate ||
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Makassar" }).format(
      new Date(),
    );
  const entryWeek = isoWeek(input.enteredAt || todayStr);
  const startWeek = shiftIsoWeek(entryWeek, 1);
  const isActive =
    (!input.outcome || input.outcome === "open") &&
    !input.archivedAt &&
    !["Deal", "Lost Deal", "Rejected"].includes(String(input.status || ""));
  const currentWeek = isoWeek(todayStr);
  const reqWeek1 = shiftIsoWeek(currentWeek, 1);
  const reqWeek2 = shiftIsoWeek(currentWeek, 2);
  const maxFutureWeek = shiftIsoWeek(currentWeek, 4);
  const stopDate =
    input.closedAt ||
    input.lostAt ||
    input.rejectedAt ||
    input.archivedAt ||
    input.updatedAt ||
    todayStr;
  const stopWeek = shiftIsoWeek(isoWeek(stopDate), 1);
  const rawEndWeek = isActive
    ? startWeek > maxFutureWeek
      ? startWeek
      : maxFutureWeek
    : startWeek > stopWeek
      ? startWeek
      : stopWeek;

  const weekly =
    input.existingWeekly && typeof input.existingWeekly === "object"
      ? input.existingWeekly
      : {};
  const keys = new Set<string>();
  let cursor = startWeek;
  for (let i = 0; i < 104; i++) {
    keys.add(cursor);
    if (cursor >= rawEndWeek) break;
    cursor = shiftIsoWeek(cursor, 1);
  }
  for (const k of Object.keys(weekly)) {
    if (/^\d{4}-W\d{2}$/.test(k) && (!isActive || k <= rawEndWeek)) {
      keys.add(k);
    }
  }
  const sorted = [...keys].sort();
  const requiredWeeks = isActive
    ? [reqWeek1, reqWeek2].filter((w) => keys.has(w))
    : [];
  const requiredWeek = requiredWeeks[0] || null;
  const startMon = isoWeekMonday(entryWeek)?.getTime() ?? 0;
  const slots: PotentialWeeklyActionSlot[] = sorted.map((week) => {
    const mon = isoWeekMonday(week)?.getTime() ?? startMon;
    const offset = Math.max(1, Math.round((mon - startMon) / (7 * 86400000)));
    const saved = weekly[week];
    const value =
      saved !== undefined && saved !== null
        ? String(saved)
        : week === startWeek && input.fallbackNextAction
          ? String(input.fallbackNextAction)
          : "";
    const isNextWeek = requiredWeek === week;
    return {
      week,
      offset,
      stepLabel: `N+${offset}`,
      dateRange: formatIsoWeekRange(week),
      value,
      isNextWeek,
      isRequired: requiredWeeks.includes(week),
    };
  });
  return {
    entryWeek,
    startWeek,
    requiredWeek,
    requiredWeeks,
    maxWeek: rawEndWeek,
    isActive,
    slots,
  };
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
  tab: "identity" | "bant" | "pipeline";
  ok: boolean;
};

export function potentialMandatoryChecklist(input: {
  amount?: string | null;
  due_on?: string | null;
  dueOn?: string | null;
  entered_at?: string | null;
  outcome?: string | null;
  status?: string | null;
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
      label: "Products",
      tab: "identity",
      ok: products.length > 0,
    },
    {
      key: "contact",
      label: "Client PIC",
      tab: "identity",
      ok: Boolean(String(d.contact || "").trim()),
    },
    {
      key: "phone",
      label: "WhatsApp / Email",
      tab: "identity",
      ok: Boolean(
        String(d.phone || "").trim() || String(d.email || "").trim(),
      ),
    },
    {
      key: "amount",
      label: "Estimated Budget",
      tab: "bant",
      ok: Boolean(input.amount && Number(input.amount) > 0),
    },
    {
      key: "authority",
      label: "Authority",
      tab: "bant",
      ok: Boolean(String(d.authority || "").trim()),
    },
    {
      key: "needs",
      label: "Needs",
      tab: "bant",
      ok: Boolean(String(d.needs || "").trim()),
    },
    {
      key: "timeline",
      label: "Timeline",
      tab: "bant",
      ok: Boolean(String(d.timeline || "").trim()),
    },
    {
      key: "nextAction",
      label: "Next Action",
      tab: "pipeline",
      ok: (() => {
        if (d.nextActionWeekly && typeof d.nextActionWeekly === "object") {
          const plan = buildPotentialNextActionWeeks({
            enteredAt: input.entered_at,
            outcome: input.outcome,
            status: input.status,
            existingWeekly: d.nextActionWeekly,
            fallbackNextAction: d.nextAction,
          });
          if (plan.requiredWeeks.length > 0) {
            return plan.requiredWeeks.every((w) =>
              Boolean(String(d.nextActionWeekly?.[w] || "").trim()),
            );
          }
        }
        return Boolean(String(d.nextAction || "").trim());
      })(),
    },
    {
      key: "dueOn",
      label: "Follow-up Date",
      tab: "pipeline",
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

export const DOCUMENT_TYPES = [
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
] as const;

export const DOCUMENT_REQUEST_TYPES_MAP: Record<
  string,
  Array<{ label: string; slaDays: number }>
> = {
  MoU: [
    { label: "Request MoU", slaDays: 2 },
    { label: "Review MoU (Admin)", slaDays: 1 },
    { label: "Review MoU (Eskalasi Divisi)", slaDays: 3 },
    { label: "Revisi MoU", slaDays: 2 },
    { label: "Penandatanganan (E-Sign)", slaDays: 1 },
    { label: "Penandatanganan (Hardcopy)", slaDays: 2 },
  ],
  Invoice: [
    { label: "Request Invoice (Normal)", slaDays: 1 },
    { label: "Split Invoice / Eskalasi Finance", slaDays: 3 },
    { label: "Revisi Invoice", slaDays: 3 },
  ],
  RAB: [
    { label: "Generate RAB (Normal)", slaDays: 1 },
    { label: "Split RAB / Eskalasi Finance", slaDays: 3 },
    { label: "Revisi RAB", slaDays: 3 },
  ],
  Revenue: [
    { label: "Upload Donasi (Revenue)", slaDays: 5 },
    { label: "Verifikasi Pembayaran", slaDays: 1 },
    { label: "Input Donasi ke Panel", slaDays: 2 },
  ],
  CS: [
    { label: "Draft Confirmation Statement", slaDays: 2 },
    { label: "Pengiriman ke Klien", slaDays: 1 },
  ],
  "Panel Admin": [{ label: "Input & Validasi Panel Admin", slaDays: 5 }],
  "Vendor Docs": [
    { label: "Kumpulkan Dokumen Vendor", slaDays: 2 },
    { label: "Isi Portal / Kirim Registrasi", slaDays: 1 },
  ],
  "BAST/BAPP": [
    { label: "Draft BAST/BAPP", slaDays: 1 },
    { label: "Review & Kirim BAST/BAPP", slaDays: 2 },
  ],
  Piutang: [{ label: "Pencatatan / Update Piutang", slaDays: 1 }],
  Lainnya: [
    { label: "Request", slaDays: 2 },
    { label: "Generate", slaDays: 2 },
    { label: "Revisi", slaDays: 2 },
    { label: "Review Internal", slaDays: 1 },
    { label: "Review Eksternal", slaDays: 3 },
    { label: "Pengiriman", slaDays: 1 },
    { label: "Penandatanganan", slaDays: 2 },
    { label: "Draft", slaDays: 2 },
  ],
};

export function getDocumentRequestOptions(documentType?: string) {
  return (
    DOCUMENT_REQUEST_TYPES_MAP[documentType || ""] ||
    DOCUMENT_REQUEST_TYPES_MAP.Lainnya
  );
}

export function getDocumentSlaDays(
  documentType?: string,
  requestType?: string,
): number {
  const opts = getDocumentRequestOptions(documentType);
  const found = opts.find((o) => o.label === requestType);
  return found ? found.slaDays : opts[0]?.slaDays || 2;
}

export function workingDaysBetween(startIso: string, endIso: string): number {
  const s = new Date(startIso.slice(0, 10) + "T00:00:00Z");
  const e = new Date(endIso.slice(0, 10) + "T00:00:00Z");
  if (!Number.isFinite(s.getTime()) || !Number.isFinite(e.getTime()) || e <= s)
    return 0;
  let count = 0;
  const cur = new Date(s.getTime());
  while (cur < e) {
    cur.setUTCDate(cur.getUTCDate() + 1);
    const day = cur.getUTCDay();
    if (day !== 0 && day !== 6) count++;
  }
  return count;
}

export function addWorkingDays(startIso: string, days: number): string {
  const d = new Date(startIso.slice(0, 10) + "T00:00:00Z");
  if (!Number.isFinite(d.getTime())) return startIso;
  let added = 0;
  while (added < days) {
    d.setUTCDate(d.getUTCDate() + 1);
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6) added++;
  }
  return d.toISOString().slice(0, 10);
}

export function evaluateDocumentSla(
  doc: {
    status?: string;
    entered_at?: string;
    data?: Record<string, any>;
  },
  todayIso = new Date().toISOString().slice(0, 10),
) {
  const d = doc.data || {};
  const documentType = String(d.documentType || "Lainnya");
  const requestType = String(d.requestType || "");
  const slaDays = getDocumentSlaDays(documentType, requestType);
  const requestedOn = String(
    d.requestedOn || (doc.entered_at ? doc.entered_at.slice(0, 10) : todayIso),
  );
  const sentOn = d.sentOn ? String(d.sentOn).slice(0, 10) : null;
  const isCompleted = doc.status === "Completed" || Boolean(sentOn);
  const endDate = sentOn || todayIso;
  const workingDays = workingDaysBetween(requestedOn, endDate);
  const overSla = workingDays > slaDays;

  if (isCompleted) {
    return {
      slaStatus: "Hijau" as const,
      label: overSla
        ? `Hijau · Selesai (Lewat SLA ${workingDays}/${slaDays} hr)`
        : `Hijau · Selesai (${workingDays}/${slaDays} hr)`,
      tone: "success" as const,
      workingDays,
      slaDays,
      requestedOn,
      sentOn,
      overSla,
    };
  }
  if (overSla) {
    return {
      slaStatus: "Merah" as const,
      label: `Merah · Melebihi SLA (${workingDays}/${slaDays} hr)`,
      tone: "danger" as const,
      workingDays,
      slaDays,
      requestedOn,
      sentOn,
      overSla: true,
    };
  }
  return {
    slaStatus: "Normal" as const,
    label: `Normal · Dalam SLA (${workingDays}/${slaDays} hr)`,
    tone: "" as const,
    workingDays,
    slaDays,
    requestedOn,
    sentOn,
    overSla: false,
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

export const RECEIVABLE_TERMS = [
  "One Time Payment",
  "2 Termin",
  "3 Termin",
  "Termin Lainnya",
] as const;

export const RECEIVABLE_LAG_STATUSES = [
  "On-going",
  "On-Time",
  "Telat",
] as const;

export const RECEIVABLE_AGING_QUALITY = [
  "Ongoing Next Action",
  "Done, solved",
  "Not yet",
] as const;

export const RECEIVABLE_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export function monthNameFromDate(isoDate?: string | null): string {
  if (!isoDate) return "";
  const m = String(isoDate).slice(0, 10).match(/^\d{4}-(\d{2})-\d{2}$/);
  if (!m) return "";
  const idx = Number(m[1]) - 1;
  return RECEIVABLE_MONTHS[idx] || "";
}

export type ReceivableMetrics = {
  amount: number;
  paidAmount: number;
  taxAmount: number;
  kurangBayar: number;
  agingDays: number;
  lagStatus: "On-going" | "On-Time" | "Telat";
  paymentMonth: string;
  agingActionQuality: string;
};

export function evaluateReceivableMetrics(
  record: {
    status?: string;
    amount?: string | number | null;
    balance?: string | number | null;
    due_on?: string | null;
    data?: Record<string, unknown>;
  },
  todayIso?: string,
): ReceivableMetrics {
  const d = record.data || {};
  const amount = Math.max(0, Number(record.amount ?? 0) || 0);
  const taxAmount = Math.max(0, Number(d.taxAmount ?? 0) || 0);
  // If balance is provided from server (amount - allocations), paidAmount = max(0, amount - balance)
  const rawBalance =
    record.balance !== undefined && record.balance !== null
      ? Math.max(0, Number(record.balance) || 0)
      : null;
  const paidAmount =
    rawBalance !== null
      ? Math.max(0, amount - rawBalance)
      : Math.max(0, Number(d.paidAmount ?? 0) || 0);
  const kurangBayar = Math.max(0, amount - paidAmount - taxAmount);

  const today =
    todayIso ||
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Makassar" }).format(
      new Date(),
    );
  const dueDate = String(record.due_on || d.dueOn || "").slice(0, 10);
  const paidOn = String(d.paidOn || "").slice(0, 10);
  const isPaid =
    record.status === "Paid" ||
    record.status === "Void" ||
    (amount > 0 && kurangBayar <= 0);

  let agingDays = 0;
  if (!isPaid && dueDate && /^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    const tMs = Date.parse(today + "T00:00:00Z");
    const dMs = Date.parse(dueDate + "T00:00:00Z");
    if (tMs > dMs) agingDays = Math.floor((tMs - dMs) / 86400000);
  }

  let lagStatus: ReceivableMetrics["lagStatus"] = "On-going";
  const manualLag = String(d.lagStatus || "");
  if (isPaid) {
    if (manualLag === "Telat" || manualLag === "On-Time") {
      lagStatus = manualLag;
    } else if (paidOn && dueDate) {
      lagStatus = paidOn > dueDate ? "Telat" : "On-Time";
    } else {
      lagStatus = "On-Time";
    }
  } else if (agingDays > 0 || manualLag === "Telat") {
    lagStatus = "Telat";
  } else if (manualLag === "On-Time") {
    lagStatus = "On-Time";
  }

  const paymentMonth =
    String(d.paymentMonth || "").trim() ||
    monthNameFromDate(dueDate) ||
    monthNameFromDate(paidOn);

  const agingActionQuality =
    String(d.agingActionQuality || "").trim() ||
    (isPaid ? "Done, solved" : "Ongoing Next Action");

  return {
    amount,
    paidAmount,
    taxAmount,
    kurangBayar,
    agingDays,
    lagStatus,
    paymentMonth,
    agingActionQuality,
  };
}

export const LEAD_TYPES = [
  "Brand",
  "Company",
  "Individual",
  "Community",
  "NGO",
  "School / Univ",
  "Gov Institution",
] as const;

export const LEAD_SEGMENTS = ["B2B", "B2C", "Community/Institution"] as const;

export const SOURCE_TYPES = [
  "Paid",
  "Organic",
  "Referral",
  "Collaboration",
  "Outbound",
] as const;

export const LIFECYCLE_STAGES = [
  "Lead",
  "MQL",
  "SQL",
  "Disqualified",
] as const;

export const MQL_STATUSES = ["MQL", "Non-MQL", "Pending Review"] as const;

export const ROUTING_DESTINATIONS = [
  "Sales",
  "Partnership",
  "Marketing",
] as const;

export const ROUTING_STATUSES = [
  "Pending",
  "Sent",
  "Accepted",
  "Returned",
  "Rerouted",
  "Rejected",
  "Nurture",
] as const;

export const DECISION_MAKER_STATUSES = [
  "Decision Maker",
  "PIC / User",
  "Influencer",
  "Unknown",
] as const;

export const BUDGET_STATUSES = [
  "Confirmed",
  "Budgeting",
  "Estimated",
  "Unknown",
] as const;

export const BUDGET_RANGES = [
  "< Rp10 Juta",
  "Rp10-25 Juta",
  "Rp25-50 Juta",
  "Rp50-100 Juta",
  "Rp100-250 Juta",
  "> Rp250 Juta",
  "Unknown",
] as const;

export const PRIMARY_NEEDS = [
  "CSR Environment",
  "Brand Campaign",
  "ESG / Sustainability",
  "Tree Planting",
  "Donation / Funding",
  "Partnership / Collaboration",
  "Employee Volunteering",
  "Community Engagement",
  "Other",
] as const;

export const PROGRAM_INTERESTS = [
  "CorporaTree",
  "CollaboraTree",
  "SustainabiliTree",
  "EducaTree",
  "Green Buddy",
  "Campaigner",
  "Carbon Offset",
  "Other",
] as const;

export const URGENCY_LEVELS = ["High", "Medium", "Low", "Unknown"] as const;
export const LEAD_PRIORITIES = ["Hot", "Warm", "Cold"] as const;
export const PREVIOUS_CSR_OPTIONS = [
  "Yes",
  "No",
  "First Time",
  "Unknown",
] as const;

export const JOB_LEVELS = [
  "C-Level / Executive",
  "Owner / Founder",
  "VP / Director",
  "Head / General Manager",
  "Manager",
  "Supervisor / Team Lead",
  "Staff / Specialist",
  "Admin / Coordinator",
  "Unknown",
] as const;

export const AUTHORITY_LEVELS = [
  "Decision Maker (C-Level / Director)",
  "Decision Maker (Manager / Head)",
  "Decision Maker (Owner / Founder)",
  "Key Influencer / Recommender",
  "PIC / Operational User",
  "Procurement / Finance Gatekeeper",
  "Unknown",
] as const;

export const TARGET_LOCATIONS = [
  "National / Multi-Province",
  "Online / Virtual",
  "DKI Jakarta",
  "Banten",
  "Jawa Barat",
  "Jawa Tengah",
  "DI Yogyakarta",
  "Jawa Timur",
  "Bali",
  "Sumatera Utara",
  "Sumatera Barat",
  "Sumatera Selatan",
  "Riau",
  "Kepulauan Riau",
  "Lampung",
  "Kalimantan Barat",
  "Kalimantan Tengah",
  "Kalimantan Selatan",
  "Kalimantan Timur",
  "Kalimantan Utara",
  "Sulawesi Selatan",
  "Sulawesi Tengah",
  "Sulawesi Utara",
  "NTB",
  "NTT",
  "Maluku",
  "Papua",
] as const;

export const PARA_CATEGORIES = [
  "Projects",
  "Areas",
  "Resources",
  "Archives",
] as const;
export type ParaCategory = (typeof PARA_CATEGORIES)[number];

export const PARA_FOLDER_PRESETS: Record<ParaCategory, string[]> = {
  Projects: [
    "Projects/Sales",
    "Projects/Partnership",
    "Projects/Marketing",
    "Projects/General",
  ],
  Areas: [
    "Areas/Sales Ops",
    "Areas/Partnership Ops",
    "Areas/Marketing Ops",
    "Areas/Finance & Admin",
  ],
  Resources: [
    "Resources/Templates",
    "Resources/Proposals & Decks",
    "Resources/Guidelines & SOP",
  ],
  Archives: [
    `Archives/${new Date().getFullYear()}`,
    "Archives/Closed Won",
    "Archives/Closed Lost",
  ],
};

export function suggestParaMetadata(opts: {
  recordType?: string;
  recordStatus?: string;
  outcome?: string;
  routingDestination?: string;
  category?: string;
  fileName?: string;
}): {
  paraCategory: ParaCategory;
  paraPath: string;
  departmentScope: string;
} {
  const dest =
    opts.routingDestination === "Partnership"
      ? "Partnership"
      : opts.routingDestination === "Marketing"
        ? "Marketing"
        : "Sales";
  const cat = String(opts.category || "");
  const fileName = String(opts.fileName || "");
  const year = new Date().getFullYear();

  if (cat === "backup" || cat.startsWith("export:")) {
    return {
      paraCategory: "Archives",
      paraPath: `Archives/${year}`,
      departmentScope: "Shared",
    };
  }
  if (cat.startsWith("report:")) {
    return {
      paraCategory: "Areas",
      paraPath: "Areas/Finance & Admin",
      departmentScope: "Shared",
    };
  }
  if (
    opts.outcome === "won" ||
    opts.outcome === "lost" ||
    opts.outcome === "rejected" ||
    opts.recordStatus === "Archived"
  ) {
    return {
      paraCategory: "Archives",
      paraPath:
        opts.outcome === "won"
          ? "Archives/Closed Won"
          : "Archives/Closed Lost",
      departmentScope: dest,
    };
  }
  if (/template|sop|guide|guideline|deck|brochure|playbook/i.test(fileName)) {
    return {
      paraCategory: "Resources",
      paraPath: "Resources/Templates",
      departmentScope: "Shared",
    };
  }
  if (opts.recordType === "documents" || opts.recordType === "receivables") {
    return {
      paraCategory: "Projects",
      paraPath: `Projects/${dest}`,
      departmentScope: dest,
    };
  }
  return {
    paraCategory: "Projects",
    paraPath: `Projects/${dest}`,
    departmentScope: dest,
  };
}
