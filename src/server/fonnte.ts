import { Hono } from "hono";
import { z } from "zod";
import { pool } from "./db";
import { requireAdmin } from "./auth";
import { AppError, type AppEnv } from "./context";
import { encrypt, decrypt } from "./security";
import { setting } from "./settings";
import { audit } from "./audit";

async function getFonnteToken(): Promise<string> {
  const row = (
    await pool.query(
      "SELECT encrypted_credentials FROM crm_lh.integrations WHERE provider='fonnte'",
    )
  ).rows[0];
  if (row?.encrypted_credentials) {
    try {
      const parsed = JSON.parse(decrypt(row.encrypted_credentials));
      if (parsed?.token) return String(parsed.token);
    } catch {
      // fall back to env
    }
  }
  return (process.env.FONNTE_TOKEN || "").trim();
}

export async function fonnteStatus() {
  const [token, enabled, target, digestHour, row] = await Promise.all([
    getFonnteToken(),
    setting<boolean>("notifications.fonnteEnabled"),
    setting<string>("notifications.fonnteTarget"),
    setting<number>("notifications.digestHour"),
    pool
      .query(
        "SELECT metadata, updated_at FROM crm_lh.integrations WHERE provider='fonnte'",
      )
      .then((r) => r.rows[0] || null),
  ]);
  return {
    configured: Boolean(token),
    enabled,
    target,
    digestHour,
    lastDigestDay: row?.metadata?.lastDigestDay || null,
    lastDigestAt: row?.metadata?.lastDigestAt || null,
    lastError: row?.metadata?.lastError || null,
    updatedAt: row?.updated_at || null,
  };
}

export async function buildDailyDigest(): Promise<{
  day: string;
  timezone: string;
  message: string;
  stats: {
    dueOrOverdue: number;
    rottenOrStagnant: number;
    slaOverdue: number;
    activePotentials: number;
    weekDeals: number;
  };
}> {
  const timezone = await setting<string>("workspace.timezone");
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(
    new Date(),
  );

  const potentials = (
    await pool.query(
      `SELECT
        r.code,
        r.company,
        r.title,
        r.status,
        r.due_on::text AS due_on,
        r.sla_due_at,
        r.data->>'nextAction' AS next_action,
        u.name AS owner_name,
        coalesce(h.rotten, false) AS rotten,
        coalesce(h.rotten_days, 0) AS rotten_days,
        coalesce(h.stagnant, false) AS stagnant,
        coalesce(h.stagnant_days, 0) AS stagnant_days
      FROM crm_lh.records r
      JOIN crm_lh.users u ON u.id=r.owner_id
      LEFT JOIN crm_lh.opportunity_health h ON h.id=r.id
      WHERE r.type='potential'
        AND r.outcome='open'
        AND r.archived_at IS NULL
        AND r.status <> 'Legacy Review'
      ORDER BY coalesce(h.rotten_days, 0) DESC, r.due_on ASC NULLS LAST
      LIMIT 50`,
    )
  ).rows;

  const dueOrOverdue = potentials.filter(
    (p) => p.due_on && p.due_on <= day,
  );
  const rottenOrStagnant = potentials.filter((p) => p.rotten || p.stagnant);
  const slaOverdue = potentials.filter(
    (p) => p.sla_due_at && new Date(p.sla_due_at) < new Date(),
  );

  const weekSummary = (
    await pool.query(
      `SELECT
        count(*) FILTER(WHERE type='deals' AND status<>'Cancelled' AND (coalesce(closed_at, entered_at) AT TIME ZONE $1)::date >= date_trunc('week', (now() AT TIME ZONE $1))::date)::int AS week_deals,
        coalesce(sum(amount) FILTER(WHERE type='deals' AND status<>'Cancelled' AND (coalesce(closed_at, entered_at) AT TIME ZONE $1)::date >= date_trunc('week', (now() AT TIME ZONE $1))::date), 0)::text AS week_deal_value
      FROM crm_lh.records
      WHERE archived_at IS NULL AND status <> 'Legacy Review'`,
      [timezone],
    )
  ).rows[0];

  const lines: string[] = [
    `*CRM Sales LH — Daily Digest (${day})*`,
    `_(Otomatis melewati data Legacy Review)_`,
    "",
    `📊 *Ringkasan Aktif*: ${potentials.length} Potential aktif · ${weekSummary?.week_deals || 0} Deal minggu ini (Rp ${Number(weekSummary?.week_deal_value || 0).toLocaleString("id-ID")})`,
    "",
  ];

  if (dueOrOverdue.length > 0) {
    lines.push(`⏰ *Jatuh Tempo / Lewat Next Action (${dueOrOverdue.length}):*`);
    for (const p of dueOrOverdue.slice(0, 8)) {
      lines.push(
        `• *${p.company}* (${p.code}) — ${p.owner_name} · Tgl: ${p.due_on}${p.next_action ? ` · "${p.next_action}"` : ""}`,
      );
    }
    lines.push("");
  }

  if (rottenOrStagnant.length > 0) {
    lines.push(
      `⚠️ *Perlu Follow-Up (Stagnant / Rotten: ${rottenOrStagnant.length}):*`,
    );
    for (const p of rottenOrStagnant.slice(0, 8)) {
      lines.push(
        `• *${p.company}* (${p.code}) — ${p.status} · Rotten ${p.rotten_days} hr / Stagnant ${p.stagnant_days} hr (${p.owner_name})`,
      );
    }
    lines.push("");
  }

  if (slaOverdue.length > 0) {
    lines.push(`🔴 *Melewati Batas SLA (${slaOverdue.length}):*`);
    for (const p of slaOverdue.slice(0, 5)) {
      lines.push(`• *${p.company}* (${p.code}) — ${p.status} (${p.owner_name})`);
    }
    lines.push("");
  }

  if (
    dueOrOverdue.length === 0 &&
    rottenOrStagnant.length === 0 &&
    slaOverdue.length === 0
  ) {
    lines.push("✅ *Semua Potential aktif dalam kondisi sehat (0 jatuh tempo, 0 rotten/stagnant).*");
  }

  return {
    day,
    timezone,
    message: lines.join("\n").trim(),
    stats: {
      dueOrOverdue: dueOrOverdue.length,
      rottenOrStagnant: rottenOrStagnant.length,
      slaOverdue: slaOverdue.length,
      activePotentials: potentials.length,
      weekDeals: Number(weekSummary?.week_deals || 0),
    },
  };
}

export async function sendFonnteMessage(
  target: string,
  message: string,
  tokenOverride?: string,
) {
  const token = tokenOverride || (await getFonnteToken());
  if (!token)
    throw new AppError(
      503,
      "FONNTE_TOKEN_MISSING",
      "Token API Fonnte belum diatur di Integrasi atau environment server.",
    );
  if (!target.trim())
    throw new AppError(
      422,
      "FONNTE_TARGET_MISSING",
      "Nomor WA / Group ID tujuan Fonnte belum diisi.",
    );

  const res = await fetch("https://api.fonnte.com/send", {
    method: "POST",
    headers: {
      Authorization: token,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      target: target.trim(),
      message,
      countryCode: "62",
    }),
    signal: AbortSignal.timeout(12000),
  });
  const data = (await res.json().catch(() => ({}))) as any;
  if (!res.ok || data.status === false) {
    throw new AppError(
      502,
      "FONNTE_SEND_FAILED",
      data?.reason || "Fonnte gagal mengirim pesan WhatsApp.",
    );
  }
  return data;
}

export async function runDailyDigest(force = false, actorId?: string) {
  const status = await fonnteStatus();
  if (!force && !status.enabled) return { skipped: true, reason: "disabled" };
  if (!status.configured || !status.target) {
    if (force) {
      throw new AppError(
        422,
        "FONNTE_INCOMPLETE",
        "Lengkapi Token Fonnte dan Nomor/Group Target terlebih dahulu.",
      );
    }
    return { skipped: true, reason: "not_configured" };
  }

  const digest = await buildDailyDigest();
  if (!force && status.lastDigestDay === digest.day) {
    return { skipped: true, reason: "already_sent_today", day: digest.day };
  }

  if (!force) {
    const currentHour = Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: digest.timezone,
        hour: "2-digit",
        hourCycle: "h23",
      }).format(new Date()),
    );
    if (currentHour < status.digestHour) {
      return { skipped: true, reason: "before_digest_hour", day: digest.day };
    }
  }

  try {
    const response = await sendFonnteMessage(status.target, digest.message);
    const meta = {
      lastDigestDay: digest.day,
      lastDigestAt: new Date().toISOString(),
      lastError: null,
    };
    await pool.query(
      `INSERT INTO crm_lh.integrations(provider, encrypted_credentials, metadata)
       VALUES('fonnte', '', $1::jsonb)
       ON CONFLICT(provider) DO UPDATE SET
         metadata = coalesce(crm_lh.integrations.metadata, '{}'::jsonb) || $1::jsonb,
         updated_at = now()`,
      [JSON.stringify(meta)],
    );
    await audit({
      requestId: `digest-${digest.day}`,
      actor: {
        id: actorId || null,
        username: "system",
        name: "Daily Digest",
        role: "Manager",
      } as any,
      action: "fonnte.digest.sent",
      module: "notifications",
      detail: { day: digest.day, stats: digest.stats },
    });
    return { ok: true, day: digest.day, stats: digest.stats, response };
  } catch (e: any) {
    await pool.query(
      `UPDATE crm_lh.integrations
       SET metadata = coalesce(metadata, '{}'::jsonb) || $1::jsonb, updated_at = now()
       WHERE provider='fonnte'`,
      [JSON.stringify({ lastError: e?.message || "send_failed" })],
    );
    throw e;
  }
}

export function startDigestScheduler() {
  const timer = setInterval(() => {
    void runDailyDigest(false).catch((err) => {
      console.error("[fonnte-digest]", err?.message || err);
    });
  }, 30 * 60_000);
  timer.unref?.();
  return () => clearInterval(timer);
}

export const fonnteRoutes = new Hono<AppEnv>();
fonnteRoutes.use("*", requireAdmin);

fonnteRoutes.get("/status", async (c) => c.json(await fonnteStatus()));

fonnteRoutes.get("/preview", async (c) => c.json(await buildDailyDigest()));

fonnteRoutes.post("/config", async (c) => {
  const b = z
    .object({
      token: z.string().trim().min(5).max(500).optional(),
      target: z.string().trim().max(500).optional(),
      enabled: z.boolean().optional(),
      digestHour: z.number().int().min(0).max(23).optional(),
    })
    .strict()
    .parse(await c.req.json());

  if (b.token) {
    await pool.query(
      `INSERT INTO crm_lh.integrations(provider, encrypted_credentials, metadata)
       VALUES('fonnte', $1, '{}'::jsonb)
       ON CONFLICT(provider) DO UPDATE SET encrypted_credentials=$1, updated_at=now()`,
      [encrypt(JSON.stringify({ token: b.token }))],
    );
  }
  const actorId = c.get("user").id;
  if (b.target !== undefined) {
    await pool.query(
      `INSERT INTO crm_lh.settings(key, value, updated_by) VALUES('notifications.fonnteTarget', $1::jsonb, $2)
       ON CONFLICT(key) DO UPDATE SET value=$1::jsonb, updated_by=$2, updated_at=now()`,
      [JSON.stringify(b.target), actorId],
    );
  }
  if (b.enabled !== undefined) {
    await pool.query(
      `INSERT INTO crm_lh.settings(key, value, updated_by) VALUES('notifications.fonnteEnabled', $1::jsonb, $2)
       ON CONFLICT(key) DO UPDATE SET value=$1::jsonb, updated_by=$2, updated_at=now()`,
      [JSON.stringify(b.enabled), actorId],
    );
  }
  if (b.digestHour !== undefined) {
    await pool.query(
      `INSERT INTO crm_lh.settings(key, value, updated_by) VALUES('notifications.digestHour', $1::jsonb, $2)
       ON CONFLICT(key) DO UPDATE SET value=$1::jsonb, updated_by=$2, updated_at=now()`,
      [JSON.stringify(b.digestHour), actorId],
    );
  }
  await audit({
    requestId: c.get("requestId"),
    actor: c.get("user"),
    action: "fonnte.config.update",
    module: "integrations",
  });
  return c.json(await fonnteStatus());
});

fonnteRoutes.post("/test-digest", async (c) => {
  return c.json(await runDailyDigest(true, c.get("user").id));
});
