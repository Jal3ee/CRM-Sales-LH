import { Hono, type MiddlewareHandler } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { randomUUID } from "node:crypto";
import * as OTPAuth from "otpauth";
import QRCode from "qrcode";
import { z } from "zod";
import { pool, tx } from "./db";
import { env } from "./env";
import { AppError, type AppEnv, type AuthUser } from "./context";
import { canAdmin } from "../shared/permissions";
import { audit } from "./audit";
import {
  hashPassword,
  verifyPassword,
  hashToken,
  randomToken,
  encrypt,
  decrypt,
} from "./security";
import { setting } from "./settings";
const COOKIE = "crm_session";
const passwordSchema = z
  .string()
  .min(12, "Password minimal 12 karakter.")
  .max(128);
function otp(secret: string, label: string) {
  return new OTPAuth.TOTP({
    issuer: "CRM Sales LH",
    label,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secret),
  });
}
function present(row: Record<string, any>): AuthUser {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    email: row.email,
    role: row.role,
    active: row.active,
    mfaEnabled: row.mfa_enabled,
    elevated: !!row.mfa_verified_at,
    accountType: row.account_type,
    mentorId: row.mentor_id,
    accessExpiresAt: row.access_expires_at,
  };
}
export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, COOKIE);
  if (!token)
    throw new AppError(
      401,
      "SESSION_REQUIRED",
      "Silakan masuk untuk melanjutkan.",
    );
  const { rows } = await pool.query(
    `SELECT u.*,coalesce(m.active AND m.account_type='permanent' AND m.role IN ('CL','BD','Lead','Manager'),false) AS mentor_active,s.id AS session_id,s.csrf_token,s.portal,s.mfa_verified_at,s.elevated_at,s.last_seen_at,s.expires_at,s.auth_version AS session_version FROM crm_lh.sessions s JOIN crm_lh.users u ON u.id=s.user_id LEFT JOIN crm_lh.users m ON m.id=u.mentor_id WHERE s.token_hash=$1`,
    [hashToken(token)],
  );
  const r = rows[0];
  if (
    !r ||
    !r.active ||
    (r.account_type === "intern" && !r.mentor_active) ||
    (r.access_expires_at &&
      new Date(r.access_expires_at).getTime() <= Date.now()) ||
    r.auth_version !== r.session_version ||
    new Date(r.expires_at).getTime() < Date.now()
  )
    throw new AppError(
      401,
      "SESSION_EXPIRED",
      "Sesi berakhir. Silakan masuk kembali.",
    );
  const idle = await setting<number>(
    r.portal === "admin" ? "auth.adminIdleMinutes" : "auth.userIdleMinutes",
  );
  if (Date.now() - new Date(r.last_seen_at).getTime() > idle * 60_000)
    throw new AppError(
      401,
      "SESSION_EXPIRED",
      "Sesi berakhir karena tidak aktif.",
    );
  if (
    !["GET", "HEAD", "OPTIONS"].includes(c.req.method) &&
    c.req.header("x-csrf-token") !== r.csrf_token
  )
    throw new AppError(
      403,
      "CSRF_INVALID",
      "Sesi keamanan tidak cocok. Muat ulang halaman.",
    );
  c.set("user", present(r));
  c.set("session", {
    id: r.session_id,
    csrf_token: r.csrf_token,
    portal: r.portal,
    mfa_verified_at: r.mfa_verified_at,
    elevated_at: r.elevated_at,
  });
  await pool.query(
    "UPDATE crm_lh.sessions SET last_seen_at=now() WHERE id=$1",
    [r.session_id],
  );
  if (!canAdmin(r.role) && (await setting<boolean>("operations.maintenance")))
    throw new AppError(
      503,
      "MAINTENANCE",
      "Workspace sedang dalam pemeliharaan. Coba lagi nanti.",
    );
  await next();
};
export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (!canAdmin(c.get("user").role))
    throw new AppError(
      403,
      "ADMIN_FORBIDDEN",
      "Role kamu tidak memiliki akses Admin Console.",
    );
  if (!c.get("user").mfaEnabled || !c.get("user").elevated)
    throw new AppError(
      403,
      "MFA_REQUIRED",
      "Verifikasi dua langkah diperlukan untuk Admin Console.",
    );
  if (
    Date.now() - new Date(c.get("session").mfa_verified_at!).getTime() >
    8 * 60 * 60_000
  )
    throw new AppError(
      403,
      "REAUTH_REQUIRED",
      "Verifikasi ulang MFA untuk melanjutkan akses console.",
    );
  await next();
};
export const authRoutes = new Hono<AppEnv>();
authRoutes.post("/login", async (c) => {
  const body = z
    .object({
      identifier: z.string().trim().min(1).max(200),
      password: z.string().min(1).max(128),
      portal: z.enum(["user", "admin", "intern"]).default("user"),
    })
    .parse(await c.req.json());
  const key = hashToken(body.identifier.toLowerCase());
  const attempts = await pool.query(
    "SELECT count(*)::int AS n FROM crm_lh.auth_attempts WHERE key_hash=$1 AND succeeded=false AND occurred_at>now()-interval '15 minutes'",
    [key],
  );
  if (attempts.rows[0].n >= (await setting<number>("auth.maxFailedAttempts")))
    throw new AppError(
      429,
      "LOGIN_COOLDOWN",
      "Terlalu banyak percobaan. Coba lagi dalam 15 menit.",
    );
  const { rows } = await pool.query(
    "SELECT u.*,coalesce(m.active AND m.account_type='permanent' AND m.role IN ('CL','BD','Lead','Manager'),false) AS mentor_active FROM crm_lh.users u LEFT JOIN crm_lh.users m ON m.id=u.mentor_id WHERE lower(u.username)=$1 OR lower(u.email)=$1",
    [body.identifier.toLowerCase()],
  );
  const row = rows[0];
  // Dummy work keeps unknown identities on the same password-hashing path.
  const valid = await verifyPassword(
    body.password,
    row?.password_hash ||
      `scrypt$131072$8$1$00000000000000000000000000000000$${"00".repeat(64)}`,
  );
  let failCode = "";
  let failStatus = 401;
  let failMessage =
    "Username atau password tidak cocok. Periksa kembali kredensial kamu.";
  if (!row || !valid) {
    failCode = "LOGIN_FAILED";
    failStatus = 401;
    failMessage =
      "Username atau password tidak cocok. Periksa kembali kredensial kamu.";
  } else if (!row.active) {
    failCode = "ACCOUNT_INACTIVE";
    failStatus = 403;
    failMessage =
      "Akun kamu sedang dinonaktifkan. Hubungi Admin LindungiHutan untuk mengaktifkan kembali.";
  } else if (
    row.access_expires_at &&
    new Date(row.access_expires_at).getTime() <= Date.now()
  ) {
    failCode =
      row.account_type === "intern" ? "INTERN_EXPIRED" : "ACCESS_EXPIRED";
    failStatus = 403;
    failMessage =
      row.account_type === "intern"
        ? "Masa magang akun kamu telah berakhir. Hubungi Admin LindungiHutan untuk perpanjangan akses."
        : "Masa aktif akun kamu telah berakhir. Hubungi Admin LindungiHutan untuk memperpanjang akses.";
  } else if (row.account_type === "intern" && !row.mentor_active) {
    failCode = "MENTOR_INACTIVE";
    failStatus = 403;
    failMessage =
      "Akses akun magang memerlukan mentor yang aktif. Hubungi Admin LindungiHutan.";
  } else if (body.portal === "intern" && row.account_type !== "intern") {
    failCode = "PORTAL_MISMATCH";
    failStatus = 403;
    failMessage =
      "Akun ini bukan akun magang (Intern). Silakan masuk melalui tab Workspace.";
  } else if (body.portal === "admin" && !canAdmin(row.role)) {
    failCode = "ADMIN_FORBIDDEN";
    failStatus = 403;
    failMessage =
      "Role kamu tidak memiliki akses ke Admin Console. Silakan masuk melalui tab Workspace.";
  }
  const allowed = !failCode;
  await tx(async (db) => {
    await db.query(
      "INSERT INTO crm_lh.auth_attempts(key_hash,succeeded) VALUES($1,$2)",
      [key, allowed],
    );
    await audit(
      {
        requestId: c.get("requestId"),
        actor: row ? { id: row.id, role: row.role } : undefined,
        action: "auth.login",
        module: "auth",
        result: allowed ? "success" : "failed",
        detail: {
          portal: body.portal,
          identityHash: key,
          reason: failCode || undefined,
        },
      },
      db,
    );
  });
  if (!allowed) throw new AppError(failStatus, failCode, failMessage);
  if (row.password_hash.startsWith("scrypt:")) {
    const upgraded = await hashPassword(body.password);
    await pool.query(
      "UPDATE crm_lh.users SET password_hash=$1 WHERE id=$2 AND password_hash=$3",
      [upgraded, row.id, row.password_hash],
    );
  }
  const token = randomToken(),
    csrf = randomToken();
  await pool.query(
    "INSERT INTO crm_lh.sessions(id,user_id,token_hash,auth_version,csrf_token,portal,expires_at) VALUES($1,$2,$3,$4,$5,$6,least(now()+$7::interval,coalesce($8::timestamptz,'infinity'::timestamptz)))",
    [
      randomUUID(),
      row.id,
      hashToken(token),
      row.auth_version,
      csrf,
      body.portal === "admin" ? "admin" : "user",
      body.portal === "admin" ? "8 hours" : "12 hours",
      row.access_expires_at,
    ],
  );
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    secure: env.production,
    sameSite: "Lax",
    path: "/",
    maxAge: body.portal === "admin" ? 28800 : 43200,
  });
  return c.json({
    user: present(row),
    csrfToken: csrf,
    mfaRequired: body.portal === "admin",
    portal: body.portal,
  });
});
authRoutes.post("/activate", async (c) => {
  const body = z
    .object({ token: z.string().min(20).max(200), password: passwordSchema })
    .parse(await c.req.json());
  const hashed = await hashPassword(body.password);
  await tx(async (db) => {
    const { rows } = await db.query(
      "SELECT * FROM crm_lh.invitations WHERE token_hash=$1 AND used_at IS NULL AND expires_at>now() FOR UPDATE",
      [hashToken(body.token)],
    );
    const invitation = rows[0];
    if (!invitation)
      throw new AppError(
        422,
        "TOKEN_INVALID",
        "Tautan tidak valid atau sudah kedaluwarsa.",
      );
    if (
      (
        await db.query(
          "SELECT 1 FROM crm_lh.users WHERE id=$1 AND access_expires_at<=now()",
          [invitation.user_id],
        )
      ).rowCount
    )
      throw new AppError(
        422,
        "ACCOUNT_EXPIRED",
        "Masa akses akun sementara telah berakhir.",
      );
    await db.query(
      "UPDATE crm_lh.users SET password_hash=$1,active=true,auth_version=auth_version+1,updated_at=now() WHERE id=$2",
      [hashed, invitation.user_id],
    );
    await db.query("UPDATE crm_lh.invitations SET used_at=now() WHERE id=$1", [
      invitation.id,
    ]);
    await db.query("DELETE FROM crm_lh.sessions WHERE user_id=$1", [
      invitation.user_id,
    ]);
    await audit(
      {
        requestId: c.get("requestId"),
        action: `auth.${invitation.purpose}`,
        module: "auth",
        target: invitation.user_id,
      },
      db,
    );
  });
  return c.json({ ok: true });
});
authRoutes.use("*", requireAuth);
authRoutes.get("/me", async (c) => {
  const u = c.get("user");
  await audit({
    requestId: c.get("requestId"),
    actor: u,
    action: "auth.session.read",
    module: "auth",
  });
  return c.json({ user: u, csrfToken: c.get("session").csrf_token });
});
authRoutes.post("/logout", async (c) => {
  await tx(async (db) => {
    await db.query("DELETE FROM crm_lh.sessions WHERE id=$1", [
      c.get("session").id,
    ]);
    await audit(
      {
        requestId: c.get("requestId"),
        actor: c.get("user"),
        action: "auth.logout",
        module: "auth",
      },
      db,
    );
  });
  deleteCookie(c, COOKIE, { path: "/" });
  return c.json({ ok: true });
});
authRoutes.post("/password", async (c) => {
  const body = z
    .object({
      currentPassword: z.string().min(1).max(128),
      password: passwordSchema,
    })
    .parse(await c.req.json());
  const { rows } = await pool.query(
    "SELECT password_hash FROM crm_lh.users WHERE id=$1",
    [c.get("user").id],
  );
  if (!(await verifyPassword(body.currentPassword, rows[0].password_hash)))
    throw new AppError(
      422,
      "PASSWORD_INVALID",
      "Password saat ini tidak cocok.",
    );
  const hashed = await hashPassword(body.password);
  await tx(async (db) => {
    await db.query(
      "UPDATE crm_lh.users SET password_hash=$1,auth_version=auth_version+1,updated_at=now() WHERE id=$2",
      [hashed, c.get("user").id],
    );
    await db.query("DELETE FROM crm_lh.sessions WHERE user_id=$1", [
      c.get("user").id,
    ]);
    await audit(
      {
        requestId: c.get("requestId"),
        actor: c.get("user"),
        action: "auth.password.change",
        module: "auth",
      },
      db,
    );
  });
  deleteCookie(c, COOKIE, { path: "/" });
  return c.json({ ok: true });
});
authRoutes.post("/mfa/setup", async (c) => {
  const u = c.get("user");
  if (!canAdmin(u.role) || u.mfaEnabled)
    throw new AppError(
      403,
      "MFA_SETUP_FORBIDDEN",
      "Setup MFA tidak tersedia untuk sesi ini.",
    );
  const secret = new OTPAuth.Secret({ size: 20 }),
    totp = otp(secret.base32, u.username);
  await pool.query(
    "UPDATE crm_lh.sessions SET pending_mfa_secret=$1 WHERE id=$2",
    [encrypt(secret.base32), c.get("session").id],
  );
  await audit({
    requestId: c.get("requestId"),
    actor: u,
    action: "auth.mfa.setup",
    module: "auth",
  });
  return c.json({
    qr: await QRCode.toDataURL(totp.toString()),
    secret: secret.base32,
  });
});
authRoutes.post("/mfa/verify", async (c) => {
  const body = z
    .object({ code: z.string().trim().min(6).max(100) })
    .parse(await c.req.json());
  const u = c.get("user");
  if (!canAdmin(u.role))
    throw new AppError(
      403,
      "ADMIN_FORBIDDEN",
      "Akses console tidak diizinkan.",
    );
  const attemptKey = hashToken(`mfa:${u.id}`);
  const recent = await pool.query(
    "SELECT count(*)::int AS n FROM crm_lh.auth_attempts WHERE key_hash=$1 AND succeeded=false AND occurred_at>now()-interval '15 minutes'",
    [attemptKey],
  );
  if (recent.rows[0].n >= 5)
    throw new AppError(
      429,
      "MFA_COOLDOWN",
      "Terlalu banyak percobaan. Coba lagi dalam 15 menit.",
    );
  const result = await tx(async (db) => {
    const { rows } = await db.query(
      "SELECT u.*,s.pending_mfa_secret FROM crm_lh.users u JOIN crm_lh.sessions s ON s.user_id=u.id WHERE s.id=$1 FOR UPDATE OF u,s",
      [c.get("session").id],
    );
    const r = rows[0],
      secret = r.mfa_enabled ? r.mfa_secret : r.pending_mfa_secret;
    if (!secret)
      throw new AppError(
        422,
        "MFA_NOT_SETUP",
        "Mulai setup authenticator terlebih dahulu.",
      );
    let valid = false,
      counter: number | null = null,
      recoveryHashes: string[] = r.recovery_hashes || [];
    if (/^\d{6}$/.test(body.code)) {
      const delta = otp(decrypt(secret), r.username).validate({
        token: body.code,
        window: 1,
      });
      counter = delta === null ? null : Math.floor(Date.now() / 30000) + delta;
      valid =
        counter !== null &&
        (r.mfa_last_counter === null || counter > Number(r.mfa_last_counter));
    } else if (r.mfa_enabled) {
      const h = hashToken(body.code);
      valid = recoveryHashes.includes(h);
      if (valid) recoveryHashes = recoveryHashes.filter((x) => x !== h);
    }
    await db.query(
      "INSERT INTO crm_lh.auth_attempts(key_hash,succeeded) VALUES($1,$2)",
      [attemptKey, valid],
    );
    await audit(
      {
        requestId: c.get("requestId"),
        actor: u,
        action: "auth.mfa.verify",
        module: "auth",
        result: valid ? "success" : "failed",
      },
      db,
    );
    if (!valid) return { valid: false, recoveryCodes: [] as string[] };
    const codes = !r.mfa_enabled
      ? Array.from({ length: 8 }, () => randomToken().slice(0, 20))
      : [];
    if (codes.length) recoveryHashes = codes.map(hashToken);
    await db.query(
      "UPDATE crm_lh.users SET mfa_enabled=true,mfa_secret=$1,mfa_last_counter=coalesce($2,mfa_last_counter),recovery_hashes=$3 WHERE id=$4",
      [secret, counter, JSON.stringify(recoveryHashes), u.id],
    );
    await db.query(
      "UPDATE crm_lh.sessions SET mfa_verified_at=now(),elevated_at=now(),pending_mfa_secret=NULL WHERE id=$1",
      [c.get("session").id],
    );
    return { valid: true, recoveryCodes: codes };
  });
  if (!result.valid)
    throw new AppError(
      422,
      "MFA_INVALID",
      "Kode tidak valid atau sudah dipakai. Tunggu kode berikutnya.",
    );
  return c.json({ ok: true, recoveryCodes: result.recoveryCodes });
});
