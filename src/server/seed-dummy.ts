import { randomUUID } from "node:crypto";
import type { DB } from "./db";
import { isoWeek, shiftIsoWeek } from "../shared/crm-fields";

function daysAgoIso(days: number, hour = 10): string {
  const d = new Date(Date.now() - days * 86400000);
  d.setUTCHours(hour - 8, 15, 0, 0); // Asia/Makassar UTC+8
  return d.toISOString();
}

function dateOnlyDaysOffset(days: number): string {
  const d = new Date(Date.now() + days * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Makassar" }).format(
    d,
  );
}

function isoWeekParts(isoTs: string) {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Makassar",
  }).format(new Date(isoTs));
  const wk = isoWeek(day);
  const [y, w] = wk.split("-");
  return { day, wk, weekYear: Number(y), weekCode: w };
}

export async function seedDummyDataset(db: DB, actorId: string) {
  await clearDummyDataset(db);

  const users = (
    await db.query(
      "SELECT id, name, role FROM crm_lh.users WHERE active=true ORDER BY created_at ASC",
    )
  ).rows;
  const ownerA = users[0]?.id || actorId;
  const ownerB = users[1]?.id || ownerA;

  const insertRec = async (opts: {
    id?: string;
    code: string;
    type: string;
    title: string;
    company: string;
    status: string;
    outcome?: string;
    amount?: string | null;
    ownerId?: string;
    leadId?: string | null;
    opportunityId?: string | null;
    dealId?: string | null;
    dueOn?: string | null;
    enteredAt: string;
    stageEnteredAt?: string;
    slaDueAt?: string | null;
    handoverAt?: string | null;
    closedAt?: string | null;
    lostAt?: string | null;
    rejectedAt?: string | null;
    updatedAt?: string;
    data: Record<string, any>;
  }) => {
    const id = opts.id || randomUUID();
    const ep = isoWeekParts(opts.enteredAt);
    const payload = { ...opts.data, isDummy: true, seedBatch: "v1" };
    await db.query(
      `INSERT INTO crm_lh.records(
        id,code,type,title,company,status,outcome,amount,currency,owner_id,
        lead_id,opportunity_id,deal_id,due_on,data,created_by,
        entered_at,entered_on,entered_week,entered_week_year,
        stage_sla_hours,sla_due_at,handover_at,closed_at,lost_at,rejected_at
      ) VALUES(
        $1,$2,$3,$4,$5,$6,$7,$8,'IDR',$9,
        $10,$11,$12,$13,$14,$15,
        $16,$17,$18,$19,
        72,$20,$21,$22,$23,$24
      )`,
      [
        id,
        opts.code,
        opts.type,
        opts.title,
        opts.company,
        opts.status,
        opts.outcome || "open",
        opts.amount ?? null,
        opts.ownerId || ownerA,
        opts.leadId ?? null,
        opts.opportunityId ?? null,
        opts.dealId ?? null,
        opts.dueOn ?? null,
        JSON.stringify(payload),
        actorId,
        opts.enteredAt,
        ep.day,
        ep.weekCode,
        ep.weekYear,
        opts.slaDueAt ?? null,
        opts.handoverAt ?? null,
        opts.closedAt ?? null,
        opts.lostAt ?? null,
        opts.rejectedAt ?? null,
      ],
    );
    await db.query(
      `UPDATE crm_lh.records
       SET entered_at=$1, entered_on=$2, entered_week=$3, entered_week_year=$4,
           stage_entered_at=$5, sla_due_at=$6, handover_at=$7,
           closed_at=$8, lost_at=$9, rejected_at=$10, updated_at=$11
       WHERE id=$12`,
      [
        opts.enteredAt,
        ep.day,
        ep.weekCode,
        ep.weekYear,
        opts.stageEnteredAt || opts.enteredAt,
        opts.slaDueAt ?? null,
        opts.handoverAt ?? null,
        opts.closedAt ?? null,
        opts.lostAt ?? null,
        opts.rejectedAt ?? null,
        opts.updatedAt || opts.stageEnteredAt || opts.enteredAt,
        id,
      ],
    );
    return id;
  };

  const addStageHistory = async (
    recordId: string,
    fromStage: string | null,
    toStage: string,
    fromTemp: string | null,
    toTemp: string,
    fromOutcome: string | null,
    toOutcome: string,
    occurredAt: string,
    elapsedSeconds: number | null,
    reason: string,
    owner = ownerA,
  ) => {
    await db.query(
      `INSERT INTO crm_lh.stage_history(
        id,record_id,actor_id,from_stage,to_stage,from_temperature,to_temperature,
        from_outcome,to_outcome,from_owner,to_owner,source,reason,occurred_at,elapsed_seconds,sla_hours
      ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'seed.dummy',$12,$13,$14,72)`,
      [
        randomUUID(),
        recordId,
        owner,
        fromStage,
        toStage,
        fromTemp,
        toTemp,
        fromOutcome,
        toOutcome,
        owner,
        owner,
        reason,
        occurredAt,
        elapsedSeconds,
      ],
    );
  };

  const addEvent = async (
    recordId: string,
    action: string,
    summary: string,
    createdAt: string,
    owner = ownerA,
  ) => {
    await db.query(
      `INSERT INTO crm_lh.record_events(id,record_id,actor_id,action,summary,version,created_at)
       VALUES($1,$2,$3,$4,$5,1,$6)`,
      [randomUUID(), recordId, owner, action, summary, createdAt],
    );
  };

  await db.query("ALTER TABLE crm_lh.records DISABLE TRIGGER entry_metadata");
  await db.query("ALTER TABLE crm_lh.records DISABLE TRIGGER capture_stage_history");
  try {
  // --- 1. ALL LEADS (6 records across 4 weeks) ---
  const ld1 = await insertRec({
    code: "LD-D01",
    type: "leads",
    title: "PT Nusantara Energi Hijau",
    company: "PT Nusantara Energi Hijau",
    status: "Diskusi",
    ownerId: ownerA,
    enteredAt: daysAgoIso(25),
    data: {
      industry: "Energy & Mining",
      scale: "Enterprise",
      city: "Jakarta Selatan",
      contact: "Rina Kusuma",
      jobTitle: "Head of Sustainability",
      phone: "+628123456001",
      email: "rina@nusantara-energi.co.id",
      website: "https://www.linkedin.com/in/rina-kusuma-csr",
      source: "Outbound",
      direction: "Outbound",
      channel: "LinkedIn",
      address: "Menara Hijau Lt. 12, Jakarta Selatan",
      notes: "Promoted from Outbound after positive LinkedIn reply.",
    },
  });

  const ld2 = await insertRec({
    code: "LD-D02",
    type: "leads",
    title: "Bank Mandiri Regional CSR",
    company: "Bank Mandiri Regional CSR",
    status: "Approach",
    ownerId: ownerB,
    enteredAt: daysAgoIso(20),
    data: {
      industry: "Banking & Finance",
      scale: "Enterprise",
      city: "Jakarta Pusat",
      contact: "Andi Pratama",
      jobTitle: "CSR Lead",
      phone: "+628123456002",
      email: "andi.pratama@mandiri-demo.co.id",
      website: "https://bankmandiri.co.id",
      source: "Website",
      direction: "Inbound",
      channel: "Form Website",
      notes: "Requested mangrove planting proposal for Q1.",
    },
  });

  const ld3 = await insertRec({
    code: "LD-D03",
    type: "leads",
    title: "PT Astra Agro Lestari Demo",
    company: "PT Astra Agro Lestari Demo",
    status: "Menubook",
    ownerId: ownerA,
    enteredAt: daysAgoIso(14),
    data: {
      industry: "Agribusiness",
      scale: "Enterprise",
      city: "Jakarta Timur",
      contact: "Dewi Anggraini",
      jobTitle: "ESG Manager",
      phone: "+628123456003",
      email: "dewi.esg@astra-demo.co.id",
      website: "https://astra-agro.co.id",
      source: "Referral",
      direction: "Inbound",
      channel: "WhatsApp",
    },
  });

  const ld4 = await insertRec({
    code: "LD-D04",
    type: "leads",
    title: "CV Karya Mandiri (Incomplete)",
    company: "CV Karya Mandiri (Incomplete)",
    status: "Baru",
    ownerId: ownerB,
    enteredAt: daysAgoIso(12),
    data: {
      industry: "Manufacturing",
      scale: "SME/UMKM",
      city: "Semarang",
      source: "Cold Outreach",
      direction: "Outbound",
      notes: "Missing PIC, WhatsApp, and Email — incomplete lead test.",
    },
  });

  const ld5 = await insertRec({
    code: "LD-D05",
    type: "leads",
    title: "Bank Mandiri Regional CSR",
    company: "Bank Mandiri Regional CSR",
    status: "Baru",
    ownerId: ownerA,
    enteredAt: daysAgoIso(3),
    data: {
      industry: "Banking & Finance",
      scale: "Enterprise",
      city: "Jakarta Pusat",
      contact: "Siti Rahma",
      jobTitle: "Partnership Coordinator",
      phone: "+628123456005",
      email: "siti@mandiri-demo.co.id",
      source: "Event",
      direction: "Inbound",
      duplicateReview: {
        status: "pending",
        flaggedAt: daysAgoIso(3),
        flaggedBy: "Demo User",
        matches: [
          {
            id: ld2,
            code: "LD-D02",
            company: "Bank Mandiri Regional CSR",
            matchBy: ["Company"],
          },
        ],
      },
    },
  });

  const ld6 = await insertRec({
    code: "LD-D06",
    type: "leads",
    title: "PT Paragon Inovasi Hijau",
    company: "PT Paragon Inovasi Hijau",
    status: "Approach",
    ownerId: ownerA,
    enteredAt: daysAgoIso(2),
    data: {
      industry: "Consumer Goods",
      scale: "Enterprise",
      city: "Tangerang Selatan",
      contact: "Fajar Nugroho",
      jobTitle: "Brand Sustainability",
      phone: "+628123456006",
      email: "fajar@paragon-demo.co.id",
      website: "https://paragon-demo.co.id",
      source: "Instagram",
      direction: "Inbound",
      channel: "Instagram DM",
      amount: "125000000",
      needs: "10,000 trees campaign for Earth Day.",
      notes: "Ready to convert to Potential via + Potential shortcut.",
    },
  });

  // --- 2. OUTBOUND (4 records) ---
  await insertRec({
    code: "OB-D01",
    type: "outbound",
    title: "PT Telkom Indonesia ESG",
    company: "PT Telkom Indonesia ESG",
    status: "Awareness",
    ownerId: ownerA,
    enteredAt: daysAgoIso(24),
    dueOn: dateOnlyDaysOffset(2),
    data: {
      industry: "Telecommunications",
      scale: "Enterprise",
      city: "Bandung",
      contact: "Budi Santoso",
      jobTitle: "VP CSR",
      phone: "+628123456011",
      email: "budi.csr@telkom-demo.co.id",
      linkedin: "https://www.linkedin.com/in/budi-santoso-csr",
      campaign: "Q4 ESG Enterprise",
      contactStatus: "Contacted",
      nextAction: "Follow up deck via LinkedIn",
    },
  });

  await insertRec({
    code: "OB-D02",
    type: "outbound",
    title: "PT Nusantara Energi Hijau",
    company: "PT Nusantara Energi Hijau",
    status: "Interest",
    ownerId: ownerA,
    leadId: ld1,
    enteredAt: daysAgoIso(26),
    dueOn: dateOnlyDaysOffset(1),
    data: {
      industry: "Energy & Mining",
      scale: "Enterprise",
      city: "Jakarta Selatan",
      contact: "Rina Kusuma",
      jobTitle: "Head of Sustainability",
      phone: "+628123456001",
      email: "rina@nusantara-energi.co.id",
      linkedin: "https://www.linkedin.com/in/rina-kusuma-csr",
      campaign: "Mining Reclamation 2026",
      contactStatus: "Response",
      nextAction: "Already in All Leads — ready for + Potential",
    },
  });

  await insertRec({
    code: "OB-D03",
    type: "outbound",
    title: "PT Kalbe Farma Tbk Demo",
    company: "PT Kalbe Farma Tbk Demo",
    status: "Cold",
    ownerId: ownerB,
    enteredAt: daysAgoIso(18),
    dueOn: dateOnlyDaysOffset(-5),
    data: {
      industry: "Healthcare",
      scale: "Enterprise",
      city: "Jakarta Timur",
      contact: "Hendra Wijaya",
      jobTitle: "Corporate Affairs",
      phone: "+628123456013",
      linkedin: "https://www.linkedin.com/in/hendra-kalbe",
      campaign: "Health & Green CSR",
      contactStatus: "No response",
      nextAction: "Send 2nd follow-up email",
    },
  });

  await insertRec({
    code: "OB-D04",
    type: "outbound",
    title: "PT GoTo Gojek Tokopedia Demo",
    company: "PT GoTo Gojek Tokopedia Demo",
    status: "Interest",
    ownerId: ownerB,
    enteredAt: daysAgoIso(5),
    dueOn: dateOnlyDaysOffset(3),
    data: {
      industry: "Technology",
      scale: "Enterprise",
      city: "Jakarta Selatan",
      contact: "Nadia Putri",
      jobTitle: "Sustainability Lead",
      phone: "+628123456014",
      email: "nadia@goto-demo.co.id",
      linkedin: "https://www.linkedin.com/in/nadia-putri-esg",
      campaign: "Tech Net Zero",
      contactStatus: "Connected",
      nextAction: "Move to All Leads and schedule intro call",
    },
  });

  // --- 3. POTENTIAL (8 records across last 4 weeks covering every case) ---
  const curWk = isoWeek(dateOnlyDaysOffset(0));
  const wPrev3 = shiftIsoWeek(curWk, -3);
  const wPrev2 = shiftIsoWeek(curWk, -2);
  const wPrev1 = shiftIsoWeek(curWk, -1);
  const wNext1 = shiftIsoWeek(curWk, 1);

  // OPP-D01: 4-week active progression (Cold -> Warm -> Warm -> Hot), Healthy, Complete
  const opp1 = await insertRec({
    code: "OPP-D01",
    type: "potential",
    title: "Reclamation 15,000 Trees Kalimantan",
    company: "PT Nusantara Energi Hijau",
    status: "Negotiation",
    outcome: "open",
    amount: "225000000",
    ownerId: ownerA,
    leadId: ld1,
    dueOn: dateOnlyDaysOffset(2),
    enteredAt: daysAgoIso(24),
    stageEnteredAt: daysAgoIso(2),
    slaDueAt: new Date(Date.now() + 48 * 3600000).toISOString(),
    handoverAt: daysAgoIso(9),
    data: {
      funnel: "Decision",
      temperature: "Hot",
      products: ["CorporaTree", "SustainabiliTree"],
      authority: "Rina Kusuma (Head of Sustainability)",
      needs: "15,000 mangrove & reclamation trees with 1-year monitoring.",
      timeline: "Q1 2027",
      contact: "Rina Kusuma",
      jobTitle: "Head of Sustainability",
      phone: "+628123456001",
      email: "rina@nusantara-energi.co.id",
      source: "Outbound",
      nextAction: "Finalize MoU draft & legal review",
      nextActionWeekly: {
        [wPrev2]: "Schedule initial discovery meeting",
        [wPrev1]: "Send tailored proposal & RAB",
        [curWk]: "Negotiate unit pricing & monitoring SLA",
        [wNext1]: "Finalize MoU draft & legal review",
      },
      notes: "4-week active progression example (healthy).",
    },
  });
  await addStageHistory(opp1, null, "Pre-Meeting", null, "Cold", null, "open", daysAgoIso(24), null, "Entered Potential", ownerA);
  await addStageHistory(opp1, "Pre-Meeting", "Initial Meeting", "Cold", "Warm", "open", "open", daysAgoIso(17), 7 * 86400, "Initial discovery completed", ownerA);
  await addStageHistory(opp1, "Initial Meeting", "Proposal Sent", "Warm", "Warm", "open", "open", daysAgoIso(10), 7 * 86400, "Proposal sent after BANT review", ownerA);
  await addStageHistory(opp1, "Proposal Sent", "Negotiation", "Warm", "Hot", "open", "open", daysAgoIso(2), 8 * 86400, "Client approved scope, negotiating contract", ownerA);
  await addEvent(opp1, "activity", "Negotiation call with procurement team", daysAgoIso(2), ownerA);

  // OPP-D02: Stagnant (9d) + Overdue SLA (Warm)
  const opp2 = await insertRec({
    code: "OPP-D02",
    type: "potential",
    title: "Mandiri Green Branch Campaign",
    company: "Bank Mandiri Regional CSR",
    status: "Initial Meeting",
    outcome: "open",
    amount: "95000000",
    ownerId: ownerB,
    leadId: ld2,
    dueOn: dateOnlyDaysOffset(-3),
    enteredAt: daysAgoIso(18),
    stageEnteredAt: daysAgoIso(9),
    slaDueAt: new Date(Date.now() - 96 * 3600000).toISOString(),
    data: {
      funnel: "Prospect",
      temperature: "Warm",
      products: ["CollabolaTree"],
      authority: "Andi Pratama (CSR Lead)",
      needs: "Employee volunteering planting in 3 coastal sites.",
      timeline: "February 2027",
      contact: "Andi Pratama",
      phone: "+628123456002",
      email: "andi.pratama@mandiri-demo.co.id",
      source: "Website",
      nextAction: "Follow up site selection approval",
      nextActionWeekly: {
        [wPrev1]: "Follow up site options",
        [curWk]: "Confirm participant headcount",
        [wNext1]: "Follow up site selection approval",
      },
      notes: "Tests Stagnant >= 7d + Overdue SLA.",
    },
  });
  await addStageHistory(opp2, null, "Pre-Meeting", null, "Cold", null, "open", daysAgoIso(18), null, "Entered Potential", ownerB);
  await addStageHistory(opp2, "Pre-Meeting", "Initial Meeting", "Cold", "Warm", "open", "open", daysAgoIso(9), 9 * 86400, "Initial meeting completed", ownerB);
  await addEvent(opp2, "activity", "Sent coastal site options via WhatsApp", daysAgoIso(5), ownerB);

  // OPP-D03: Rotten (18d) + Stagnant (18d) + Overdue SLA + Incomplete Required Fields
  const opp3 = await insertRec({
    code: "OPP-D03",
    type: "potential",
    title: "Astra Agro Biodiversity Pilot",
    company: "PT Astra Agro Lestari Demo",
    status: "Pre-Meeting",
    outcome: "open",
    amount: null,
    ownerId: ownerA,
    leadId: ld3,
    dueOn: null,
    enteredAt: daysAgoIso(18),
    stageEnteredAt: daysAgoIso(18),
    slaDueAt: new Date(Date.now() - 360 * 3600000).toISOString(),
    data: {
      funnel: "Prospect",
      temperature: "Cold",
      products: [],
      contact: "Dewi Anggraini",
      phone: "+628123456003",
      email: "dewi.esg@astra-demo.co.id",
      source: "Referral",
      nextAction: "",
      nextActionWeekly: {
        [wPrev2]: "Reach out to ESG Manager",
      },
      notes: "Tests Rotten >= 14d, Stagnant >= 7d, Overdue SLA, and Incomplete checklist.",
    },
  });
  await addStageHistory(opp3, null, "Pre-Meeting", null, "Cold", null, "open", daysAgoIso(18), null, "Entered Potential", ownerA);

  // OPP-D04: Multi-transition in same week (Split Heatmap Box in W-1!)
  const opp4 = await insertRec({
    code: "OPP-D04",
    type: "potential",
    title: "Paragon Earth Day 10k Trees",
    company: "PT Paragon Inovasi Hijau",
    status: "Proposal Sent",
    outcome: "open",
    amount: "140000000",
    ownerId: ownerA,
    leadId: ld6,
    dueOn: dateOnlyDaysOffset(4),
    enteredAt: daysAgoIso(11),
    stageEnteredAt: daysAgoIso(2),
    slaDueAt: new Date(Date.now() + 24 * 3600000).toISOString(),
    data: {
      funnel: "Decision",
      temperature: "Hot",
      products: ["PublicaTree", "CSR Lite"],
      authority: "Fajar Nugroho (Brand Sustainability)",
      needs: "Public campaign microsite + 10,000 trees.",
      timeline: "March 2027",
      contact: "Fajar Nugroho",
      phone: "+628123456006",
      email: "fajar@paragon-demo.co.id",
      source: "Instagram",
      nextAction: "Present campaign timeline to marketing VP",
      nextActionWeekly: {
        [curWk]: "Initial call & BANT qualification",
        [wNext1]: "Present campaign timeline to marketing VP",
      },
      notes: "Tests split heatmap box (multiple transitions in same week).",
    },
  });
  await addStageHistory(opp4, null, "Pre-Meeting", null, "Cold", null, "open", daysAgoIso(11), null, "Entered Potential", ownerA);
  await addStageHistory(opp4, "Pre-Meeting", "Initial Meeting", "Cold", "Warm", "open", "open", daysAgoIso(9), 2 * 86400, "Fast-tracked initial call", ownerA);
  await addStageHistory(opp4, "Initial Meeting", "Proposal Sent", "Warm", "Hot", "open", "open", daysAgoIso(7), 2 * 86400, "Delivered proposal same week", ownerA);
  await addEvent(opp4, "activity", "Proposal walkthrough completed", daysAgoIso(1), ownerA);

  // OPP-D05: Closed WON (Deal) in W-1 + linked Deal + Deal Admin + 2 Receivables (Paid & Overdue)
  const opp5 = await insertRec({
    code: "OPP-D05",
    type: "potential",
    title: "Nusantara Phase 1 Mangrove",
    company: "PT Nusantara Energi Hijau",
    status: "Deal",
    outcome: "won",
    amount: "180000000",
    ownerId: ownerA,
    leadId: ld1,
    dueOn: dateOnlyDaysOffset(-7),
    enteredAt: daysAgoIso(25),
    stageEnteredAt: daysAgoIso(7),
    handoverAt: daysAgoIso(12),
    closedAt: daysAgoIso(7),
    updatedAt: daysAgoIso(7),
    data: {
      funnel: "Decision",
      temperature: "Hot",
      products: ["CorporaTree"],
      authority: "Rina Kusuma (Head of Sustainability)",
      needs: "12,000 mangrove trees in Demak.",
      timeline: "December 2026",
      contact: "Rina Kusuma",
      phone: "+628123456001",
      email: "rina@nusantara-energi.co.id",
      source: "Outbound",
      nextAction: "Handed over to Finance & Ops",
      nextActionWeekly: {
        [wPrev2]: "Submit final quotation",
        [wPrev1]: "Sign MoU & close deal",
      },
    },
  });
  await addStageHistory(opp5, null, "Pre-Meeting", null, "Cold", null, "open", daysAgoIso(25), null, "Entered Potential", ownerA);
  await addStageHistory(opp5, "Pre-Meeting", "Proposal Sent", "Cold", "Warm", "open", "open", daysAgoIso(18), 7 * 86400, "Proposal delivered", ownerA);
  await addStageHistory(opp5, "Proposal Sent", "CS/MoU", "Warm", "Hot", "open", "open", daysAgoIso(11), 7 * 86400, "Contract review", ownerA);
  await addStageHistory(opp5, "CS/MoU", "Deal", "Hot", "Hot", "open", "won", daysAgoIso(7), 4 * 86400, "MoU signed", ownerA);

  const deal1 = await insertRec({
    code: "DEAL-D01",
    type: "deals",
    title: "Nusantara Phase 1 Mangrove",
    company: "PT Nusantara Energi Hijau",
    status: "Active",
    outcome: "won",
    amount: "180000000",
    ownerId: ownerA,
    leadId: ld1,
    opportunityId: opp5,
    enteredAt: daysAgoIso(7),
    closedAt: daysAgoIso(7),
    data: {
      dealOn: dateOnlyDaysOffset(-7),
      plantingOn: dateOnlyDaysOffset(20),
      scope: "12,000 mangrove trees in Demak + 12-month survival report.",
    },
  });

  await insertRec({
    code: "ADM-D01",
    type: "deal-admin",
    title: "Nusantara Phase 1 Mangrove",
    company: "PT Nusantara Energi Hijau",
    status: "Dalam Proses",
    outcome: "open",
    amount: "180000000",
    ownerId: ownerA,
    leadId: ld1,
    opportunityId: opp5,
    dealId: deal1,
    enteredAt: daysAgoIso(7),
    data: {
      checklist: { mou: true, invoice: true, bast: false, report: false },
    },
  });

  const inv1 = await insertRec({
    code: "INV-D01",
    type: "receivables",
    title: "Nusantara Phase 1 - Term 1 (DP 50%)",
    company: "PT Nusantara Energi Hijau",
    status: "Paid",
    outcome: "won",
    amount: "90000000",
    ownerId: ownerA,
    leadId: ld1,
    opportunityId: opp5,
    dealId: deal1,
    dueOn: dateOnlyDaysOffset(-2),
    enteredAt: daysAgoIso(6),
    closedAt: daysAgoIso(3),
    data: {
      invoiceNumber: "INV-LH-2026-D01",
      plantingId: "TNM-2026-D01",
      plantingDate: dateOnlyDaysOffset(20),
      paymentTerm: "DP / Termin",
      receivableLabel: "Term 1 (50%)",
      taxAmount: "1800000",
      paidOn: dateOnlyDaysOffset(-3),
      lagStatus: "On-Time",
      agingActionQuality: "Done, solved",
      nextAction: "Completed",
    },
  });
  await db.query(
    "INSERT INTO crm_lh.invoices(record_id,invoice_number,issued_on) VALUES($1,$2,$3)",
    [inv1, "INV-LH-2026-D01", dateOnlyDaysOffset(-6)],
  );

  const inv2 = await insertRec({
    code: "INV-D02",
    type: "receivables",
    title: "Nusantara Phase 1 - Term 2 (Pelunasan)",
    company: "PT Nusantara Energi Hijau",
    status: "Issued",
    outcome: "open",
    amount: "90000000",
    ownerId: ownerA,
    leadId: ld1,
    opportunityId: opp5,
    dealId: deal1,
    dueOn: dateOnlyDaysOffset(-4),
    enteredAt: daysAgoIso(6),
    data: {
      invoiceNumber: "INV-LH-2026-D02",
      plantingId: "TNM-2026-D01",
      plantingDate: dateOnlyDaysOffset(20),
      paymentTerm: "DP / Termin",
      receivableLabel: "Term 2 (50%)",
      taxAmount: "1800000",
      lagStatus: "Telat",
      agingActionQuality: "Ongoing Next Action",
      nextAction: "Follow up finance AP for settlement",
    },
  });
  await db.query(
    "INSERT INTO crm_lh.invoices(record_id,invoice_number,issued_on) VALUES($1,$2,$3)",
    [inv2, "INV-LH-2026-D02", dateOnlyDaysOffset(-6)],
  );

  // OPP-D06: Closed LOST DEAL in W-2
  const opp6 = await insertRec({
    code: "OPP-D06",
    type: "potential",
    title: "Mandiri Tree Planting Q4",
    company: "Bank Mandiri Regional CSR",
    status: "Lost Deal",
    outcome: "lost",
    amount: "75000000",
    ownerId: ownerB,
    leadId: ld2,
    enteredAt: daysAgoIso(23),
    stageEnteredAt: daysAgoIso(14),
    closedAt: daysAgoIso(14),
    lostAt: daysAgoIso(14),
    updatedAt: daysAgoIso(14),
    data: {
      funnel: "Prospect",
      temperature: "Warm",
      products: ["EducaTree"],
      authority: "Andi Pratama (CSR Lead)",
      needs: "School planting activation.",
      timeline: "Q4 2026",
      contact: "Andi Pratama",
      phone: "+628123456002",
      source: "Website",
      closureCategory: "Budget / Pricing",
      closureReason: "Client budget reallocated to 2027.",
      nextAction: "Re-engage in Q1",
      nextActionWeekly: {
        [wPrev2]: "Submit revised budget",
      },
    },
  });
  await addStageHistory(opp6, null, "Pre-Meeting", null, "Cold", null, "open", daysAgoIso(23), null, "Entered Potential", ownerB);
  await addStageHistory(opp6, "Pre-Meeting", "Proposal Sent", "Cold", "Warm", "open", "open", daysAgoIso(17), 6 * 86400, "Sent proposal", ownerB);
  await addStageHistory(opp6, "Proposal Sent", "Lost Deal", "Warm", "Warm", "open", "lost", daysAgoIso(14), 3 * 86400, "Client budget reallocated to 2027.", ownerB);

  // OPP-D07: Closed REJECTED in W0
  const opp7 = await insertRec({
    code: "OPP-D07",
    type: "potential",
    title: "Karya Mandiri CSR Trial",
    company: "CV Karya Mandiri (Incomplete)",
    status: "Rejected",
    outcome: "rejected",
    amount: "15000000",
    ownerId: ownerB,
    leadId: ld4,
    enteredAt: daysAgoIso(8),
    stageEnteredAt: daysAgoIso(1),
    closedAt: daysAgoIso(1),
    rejectedAt: daysAgoIso(1),
    updatedAt: daysAgoIso(1),
    data: {
      funnel: "Prospect",
      temperature: "Cold",
      products: ["CSR Lite"],
      source: "Cold Outreach",
      closureCategory: "Not Qualified",
      closureReason: "Below minimum project scope.",
      nextAction: "Closed",
      nextActionWeekly: {
        [curWk]: "Qualify minimum budget",
      },
    },
  });
  await addStageHistory(opp7, null, "Pre-Meeting", null, "Cold", null, "open", daysAgoIso(8), null, "Entered Potential", ownerB);
  await addStageHistory(opp7, "Pre-Meeting", "Rejected", "Cold", "Cold", "open", "rejected", daysAgoIso(1), 7 * 86400, "Below minimum project scope.", ownerB);

  // OPP-D08: Closed MOVED TO OTHER DIV (transferred) in W-1
  const opp8 = await insertRec({
    code: "OPP-D08",
    type: "potential",
    title: "Astra Carbon Offset Advisory",
    company: "PT Astra Agro Lestari Demo",
    status: "Initial Meeting",
    outcome: "transferred",
    amount: "300000000",
    ownerId: ownerA,
    leadId: ld3,
    enteredAt: daysAgoIso(15),
    stageEnteredAt: daysAgoIso(8),
    closedAt: daysAgoIso(8),
    updatedAt: daysAgoIso(8),
    data: {
      funnel: "Prospect",
      temperature: "Cold",
      products: ["SustainabiliTree"],
      contact: "Dewi Anggraini",
      source: "Referral",
      closureCategory: "Transferred",
      closureReason: "Handled by Carbon Consulting division.",
      nextAction: "Transferred to Carbon team",
      nextActionWeekly: {
        [wPrev1]: "Handover notes to Carbon team",
      },
    },
  });
  await addStageHistory(opp8, null, "Pre-Meeting", null, "Cold", null, "open", daysAgoIso(15), null, "Entered Potential", ownerA);
  await addStageHistory(opp8, "Pre-Meeting", "Initial Meeting", "Cold", "Cold", "open", "transferred", daysAgoIso(8), 7 * 86400, "Handled by Carbon Consulting division.", ownerA);

  // --- 4. DOCUMENT REQUESTS (On-SLA & Overdue Merah) ---
  await insertRec({
    code: "DOC-D01",
    type: "documents",
    title: "PT Nusantara Energi Hijau MOU",
    company: "PT Nusantara Energi Hijau",
    status: "In Progress",
    outcome: "open",
    ownerId: ownerA,
    leadId: ld1,
    opportunityId: opp1,
    dueOn: dateOnlyDaysOffset(-2),
    enteredAt: daysAgoIso(5),
    data: {
      documentType: "MoU",
      requestType: "Request MoU",
      requestedOn: dateOnlyDaysOffset(-5),
      notes: "Overdue SLA document request test.",
    },
  });

  await insertRec({
    code: "DOC-D02",
    type: "documents",
    title: "PT Paragon Inovasi Hijau RAB",
    company: "PT Paragon Inovasi Hijau",
    status: "Completed",
    outcome: "open",
    ownerId: ownerA,
    leadId: ld6,
    opportunityId: opp4,
    dueOn: dateOnlyDaysOffset(1),
    enteredAt: daysAgoIso(2),
    data: {
      documentType: "RAB",
      requestType: "Request RAB",
      requestedOn: dateOnlyDaysOffset(-2),
      sentOn: dateOnlyDaysOffset(-1),
      notes: "Completed on SLA.",
    },
  });

  // --- 5. NOTIFICATIONS (so badge & tab bar count show up immediately) ---
  await db.query(
    `INSERT INTO crm_lh.notifications(id,user_id,title,body,record_id,created_at)
     VALUES($1,$2,$3,$4,$5,$6)`,
    [
      randomUUID(),
      actorId,
      "SLA Overdue Alert",
      "OPP-D02 · Bank Mandiri Regional CSR has exceeded stage SLA.",
      opp2,
      daysAgoIso(0, 8),
    ],
  );
  await db.query(
    `INSERT INTO crm_lh.notifications(id,user_id,title,body,record_id,created_at)
     VALUES($1,$2,$3,$4,$5,$6)`,
    [
      randomUUID(),
      actorId,
      "Duplicate Lead Review",
      "LD-D05 · Bank Mandiri Regional CSR flagged for duplicate check.",
      ld5,
      daysAgoIso(0, 9),
    ],
  );

  return { alreadySeeded: false, created: 20 };
  } finally {
    await db.query("ALTER TABLE crm_lh.records ENABLE TRIGGER entry_metadata");
    await db.query("ALTER TABLE crm_lh.records ENABLE TRIGGER capture_stage_history");
  }
}

export async function clearDummyDataset(db: DB) {
  const idsRes = await db.query(
    "SELECT id FROM crm_lh.records WHERE data->>'isDummy'='true'",
  );
  const ids: string[] = idsRes.rows.map((r) => r.id);
  if (ids.length === 0) return { deleted: 0 };

  await db.query(
    "DELETE FROM crm_lh.notifications WHERE record_id = ANY($1::uuid[])",
    [ids],
  );
  await db.query(
    "DELETE FROM crm_lh.allocations WHERE invoice_id = ANY($1::uuid[])",
    [ids],
  );
  await db.query(
    "DELETE FROM crm_lh.invoices WHERE record_id = ANY($1::uuid[])",
    [ids],
  );
  await db.query(
    "DELETE FROM crm_lh.record_events WHERE record_id = ANY($1::uuid[])",
    [ids],
  );
  // stage_history is append-only via trigger, so clear dependents safely where allowed or disable trigger inside tx
  await db.query("ALTER TABLE crm_lh.stage_history DISABLE TRIGGER stage_history_append_only");
  await db.query(
    "DELETE FROM crm_lh.stage_history WHERE record_id = ANY($1::uuid[])",
    [ids],
  );
  await db.query("ALTER TABLE crm_lh.stage_history ENABLE TRIGGER stage_history_append_only");

  // Break self-references before deleting records
  await db.query(
    "UPDATE crm_lh.records SET lead_id=NULL, opportunity_id=NULL, deal_id=NULL WHERE id = ANY($1::uuid[])",
    [ids],
  );
  const del = await db.query(
    "DELETE FROM crm_lh.records WHERE id = ANY($1::uuid[])",
    [ids],
  );
  return { deleted: del.rowCount || 0 };
}
