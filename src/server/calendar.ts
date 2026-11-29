import { Hono } from "hono";
import { pool, tx } from "./db";
import { env } from "./env";
import { requireAdmin } from "./auth";
import { type AppEnv, AppError } from "./context";
import { encrypt, decrypt, randomToken, hashToken } from "./security";
import { audit } from "./audit";

const redirect = () =>
  process.env.GOOGLE_CALENDAR_REDIRECT_URI ||
  `${env.origin}/api/v1/calendar/callback`;
export async function calendarStatus() {
  return {
    configured: !!(env.googleClientId && env.googleClientSecret),
    connected: !!(
      await pool.query(
        "SELECT 1 FROM crm_lh.integrations WHERE provider='google_calendar'",
      )
    ).rowCount,
    redirectUri: redirect(),
  };
}
async function accessToken() {
  const row = (
    await pool.query(
      "SELECT encrypted_credentials FROM crm_lh.integrations WHERE provider='google_calendar'",
    )
  ).rows[0];
  if (!row)
    throw new AppError(
      503,
      "CALENDAR_NOT_CONNECTED",
      "Hubungkan Google Calendar dari Pengaturan > Integrasi terlebih dahulu. Meeting tetap tersimpan di CRM.",
    );
  const tokens = JSON.parse(decrypt(row.encrypted_credentials));
  if (tokens.accessToken && tokens.expiresAt > Date.now() + 60000)
    return tokens.accessToken as string;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      refresh_token: tokens.refreshToken,
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok)
    throw new AppError(
      503,
      "CALENDAR_RECONNECT",
      "Izin Google Calendar perlu dihubungkan ulang.",
    );
  const data = (await res.json()) as any;
  tokens.accessToken = data.access_token;
  tokens.expiresAt = Date.now() + data.expires_in * 1000;
  await pool.query(
    "UPDATE crm_lh.integrations SET encrypted_credentials=$1,updated_at=now() WHERE provider='google_calendar'",
    [encrypt(JSON.stringify(tokens))],
  );
  return tokens.accessToken as string;
}
// Stable client-generated IDs make retries safe after a network timeout.
export async function writeCalendarEvent(
  meeting: any,
  sendInvites: boolean,
  createMeet = true,
) {
  const token = await accessToken();
  const body: Record<string, any> = {
    id: meeting.calendar_event_id,
    summary: meeting.title,
    description: `CRM ${meeting.record_id}\nPIC Client: ${meeting.client_name}\n${meeting.notes}`,
    location: meeting.location,
    start: {
      dateTime: new Date(meeting.starts_at).toISOString(),
      timeZone: meeting.timezone,
    },
    end: {
      dateTime: new Date(meeting.ends_at).toISOString(),
      timeZone: meeting.timezone,
    },
    attendees: meeting.attendees,
    status: meeting.status === "Cancelled" ? "cancelled" : "confirmed",
    extendedProperties: { private: { crmMeetingId: meeting.id } },
    ...(createMeet
      ? {
          conferenceData: {
            createRequest: {
              requestId: `gmeet-${meeting.calendar_event_id}`,
              conferenceSolutionKey: { type: "hangoutsMeet" },
            },
          },
        }
      : {}),
  };
  const root =
    "https://www.googleapis.com/calendar/v3/calendars/primary/events";
  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  const query = `?sendUpdates=${sendInvites ? "all" : "none"}${createMeet ? "&conferenceDataVersion=1" : ""}`;
  const request = async (url: string, method: string, payload: unknown) => {
    try {
      return await fetch(url, {
        method,
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(9000),
      });
    } catch {
      throw new AppError(
        502,
        "CALENDAR_SYNC_FAILED",
        "Koneksi Google Calendar terputus. Meeting tersimpan di CRM; sinkronkan ulang untuk mencoba lagi.",
      );
    }
  };
  let res = await request(root + query, "POST", body);
  if (res.status === 409) {
    const { id, ...patch } = body;
    res = await request(`${root}/${id}${query}`, "PATCH", patch);
  }
  if (!res.ok)
    throw new AppError(
      502,
      "CALENDAR_SYNC_FAILED",
      "Google Calendar belum menerima perubahan. Meeting tersimpan; coba sinkronkan lagi setelah memeriksa integrasi.",
    );
  return (await res.json()) as {
    id: string;
    htmlLink?: string;
    hangoutLink?: string;
    conferenceData?: {
      entryPoints?: Array<{ entryPointType?: string; uri?: string }>;
    };
  };
}
export const calendarRoutes = new Hono<AppEnv>();
calendarRoutes.get("/status", async (c) => c.json(await calendarStatus()));
calendarRoutes.get("/connect", requireAdmin, async (c) => {
  if (!env.googleClientId || !env.googleClientSecret)
    throw new AppError(
      503,
      "GOOGLE_CLIENT_MISSING",
      "Isi OAuth Google di environment server.",
    );
  const state = randomToken();
  await pool.query(
    "INSERT INTO crm_lh.oauth_states(state_hash,actor_id,session_id,provider,expires_at) VALUES($1,$2,$3,'google_calendar',now()+interval '10 minutes')",
    [hashToken(state), c.get("user").id, c.get("session").id],
  );
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: env.googleClientId,
    redirect_uri: redirect(),
    response_type: "code",
    scope: "https://www.googleapis.com/auth/calendar.events",
    access_type: "offline",
    prompt: "consent",
    state,
  }).toString();
  await audit({
    requestId: c.get("requestId"),
    actor: c.get("user"),
    action: "calendar.connect.start",
    module: "integrations",
  });
  return c.json({ url: url.toString() });
});
calendarRoutes.get("/callback", requireAdmin, async (c) => {
  const state = c.req.query("state"),
    code = c.req.query("code");
  if (!state)
    throw new AppError(403, "OAUTH_STATE_INVALID", "Sesi koneksi tidak valid.");
  const row = await pool.query(
    "DELETE FROM crm_lh.oauth_states WHERE state_hash=$1 AND actor_id=$2 AND session_id=$3 AND provider='google_calendar' AND expires_at>now() RETURNING state_hash",
    [hashToken(state), c.get("user").id, c.get("session").id],
  );
  if (!row.rowCount)
    throw new AppError(
      403,
      "OAUTH_STATE_INVALID",
      "Mulai koneksi kembali dari Integrasi.",
    );
  if (!code) return c.redirect("/admin/configuration?calendar=cancelled");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: env.googleClientId,
      client_secret: env.googleClientSecret,
      redirect_uri: redirect(),
      code,
      grant_type: "authorization_code",
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok)
    throw new AppError(
      502,
      "CALENDAR_OAUTH_FAILED",
      "Google Calendar tidak dapat dihubungkan. Periksa callback dan Calendar API pada Google Cloud.",
    );
  const tokens = (await res.json()) as any;
  if (!tokens.refresh_token)
    throw new AppError(
      422,
      "OFFLINE_TOKEN_REQUIRED",
      "Izin offline diperlukan. Hubungkan ulang dengan consent.",
    );
  if (
    tokens.scope &&
    !tokens.scope
      .split(" ")
      .includes("https://www.googleapis.com/auth/calendar.events")
  )
    throw new AppError(
      422,
      "CALENDAR_SCOPE_REQUIRED",
      "Izin Calendar events belum diberikan.",
    );
  await tx(async (db) => {
    await db.query(
      "INSERT INTO crm_lh.integrations(provider,encrypted_credentials,metadata) VALUES('google_calendar',$1,'{\"calendarId\":\"primary\"}') ON CONFLICT(provider) DO UPDATE SET encrypted_credentials=excluded.encrypted_credentials,updated_at=now()",
      [
        encrypt(
          JSON.stringify({
            refreshToken: tokens.refresh_token,
            accessToken: tokens.access_token,
            expiresAt: Date.now() + tokens.expires_in * 1000,
          }),
        ),
      ],
    );
    await audit(
      {
        requestId: c.get("requestId"),
        actor: c.get("user"),
        action: "calendar.connect.complete",
        module: "integrations",
      },
      db,
    );
  });
  return c.redirect("/admin/configuration?calendar=connected");
});
