import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import ExcelJS from "exceljs";
import profiles from "../../src/shared/import-profiles.json";
import { readFile, readdir } from "node:fs/promises";
import {
  ROLES,
  canAdmin,
  canFinance,
  type Role,
} from "../../src/shared/permissions";
process.env.CRM_DB_SCHEMA = `crm_lh_test_${randomUUID().replaceAll("-", "").slice(0, 16)}`;
const { pool, schemaName } = await import("../../src/server/db");
const { hashPassword, hashToken, randomToken } =
  await import("../../src/server/security");
const { app } = await import("../../src/server/app");
const { commitImport } = await import("../../src/server/imports");
const { env } = await import("../../src/server/env");
const sessions = new Map<Role, { cookie: string; csrf: string; id: string }>();
const { registerV03Tests } = await import("./v03-cases");
const { registerV04Tests } = await import("./v04-cases");
registerV03Tests({ pool, req, sessions, leadAndPotential, app, env });
registerV04Tests({ pool, req, sessions, leadAndPotential, app, env });
test("opportunity health separates stage age from recorded activity and administrative edits", async () => {
  const { potential } = await leadAndPotential();
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    await db.query("ALTER TABLE crm_lh.records DISABLE TRIGGER entry_metadata");
    await db.query(
      "UPDATE crm_lh.records SET entered_at=now()-interval '20 days',stage_entered_at=now()-interval '8 days' WHERE id=$1",
      [potential.id],
    );
    await db.query("ALTER TABLE crm_lh.records ENABLE TRIGGER entry_metadata");
    await db.query("COMMIT");
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    db.release();
  }
  const health = async () =>
    (await req("Manager", `/api/v1/record/${potential.id}`)).data.record.health;
  assert.equal((await health()).stagnant_days, 8);
  assert.equal((await health()).rotten_days, 20);
  assert.equal((await health()).stagnant, true);
  assert.equal((await health()).rotten, true);
  await pool.query(
    'UPDATE crm_lh.records SET updated_at=now(),data=data||\'{"notes":"Administrative correction"}\'::jsonb WHERE id=$1',
    [potential.id],
  );
  assert.equal((await health()).rotten_days, 20);
  const filtered = await req(
    "Manager",
    "/api/v1/records/potential?health=rotten&sort=stagnant",
  );
  assert.equal(filtered.status, 200);
  assert.ok(filtered.data.items.some((r: any) => r.id === potential.id));
  const board = await req(
    "Manager",
    "/api/v1/pipeline?health=stagnant&sort=stagnant",
  );
  assert.equal(board.status, 200);
  assert.equal(
    board.data.items.find((r: any) => r.id === potential.id).health
      .stagnant_days,
    8,
  );
  const report = await req("Manager", "/api/v1/reports?health=rotten");
  assert.equal(report.status, 200);
  assert.ok(report.data.health.rotten >= 1);
  assert.ok(report.data.salespeople.some((p: any) => p.rotten >= 1));
  await pool.query(
    "UPDATE crm_lh.records SET status='Initial Meeting' WHERE id=$1",
    [potential.id],
  );
  assert.equal((await health()).stagnant_days, 0);
  assert.equal((await health()).rotten_days, 20);
  await pool.query(
    "INSERT INTO crm_lh.record_events(id,record_id,actor_id,action,summary,version) VALUES($1,$2,$3,'activity','Client contacted',1)",
    [randomUUID(), potential.id, sessions.get("Manager")!.id],
  );
  assert.equal((await health()).rotten_days, 0);
  assert.equal((await health()).rotten, false);
  await pool.query(
    "INSERT INTO crm_lh.settings(key,value,updated_by) VALUES('pipeline.stagnantDays','1',$1) ON CONFLICT(key) DO UPDATE SET value='1'",
    [sessions.get("Manager")!.id],
  );
  assert.equal((await health()).stagnant_threshold, 1);
  await pool.query(
    "DELETE FROM crm_lh.settings WHERE key='pipeline.stagnantDays'",
  );
  await pool.query("UPDATE crm_lh.records SET outcome='lost' WHERE id=$1", [
    potential.id,
  ]);
  assert.equal(await health(), null);
});
before(async () => {
  assert.match(schemaName, /^crm_lh_test_[a-f0-9]{16}$/);
  for (const file of (await readdir("db"))
    .filter((f) => /^\d{3}_.*\.sql$/.test(f))
    .sort()) {
    await pool.query(await readFile(`db/${file}`, "utf8"));
    await pool.query("INSERT INTO crm_lh.migrations(name) VALUES($1)", [
      file.replace(/\.sql$/, ""),
    ]);
  }
  const hash = await hashPassword("IntegrationTestOnly2026!");
  for (const role of ROLES) {
    const id = randomUUID(),
      token = randomToken(),
      csrf = randomToken();
    await pool.query(
      "INSERT INTO crm_lh.users(id,username,name,role,password_hash,mfa_enabled) VALUES($1,$2,$3,$4,$5,$6)",
      [
        id,
        `test_${role.toLowerCase()}`,
        `Fixture ${role}`,
        role,
        hash,
        canAdmin(role),
      ],
    );
    await pool.query(
      "INSERT INTO crm_lh.sessions(id,user_id,token_hash,auth_version,csrf_token,portal,mfa_verified_at,elevated_at,expires_at) VALUES($1,$2,$3,1,$4,'user',now(),now(),now()+interval '1 hour')",
      [randomUUID(), id, hashToken(token), csrf],
    );
    sessions.set(role, { cookie: `crm_session=${token}`, csrf, id });
  }
});
after(async () => {
  assert.match(schemaName, /^crm_lh_test_[a-f0-9]{16}$/);
  await pool.query("DROP SCHEMA crm_lh CASCADE");
  await pool.end();
});
async function req(
  role: Role,
  path: string,
  body?: unknown,
  method = "GET",
  key?: string,
) {
  if (path.endsWith("/stage") && body && typeof body === "object")
    body = { temperature: "Cold", ...body };
  const s = sessions.get(role)!;
  const response = await app.request(path, {
    method,
    headers: {
      Origin: env.origin,
      Cookie: s.cookie,
      "X-CSRF-Token": s.csrf,
      "Content-Type": "application/json",
      ...(key ? { "Idempotency-Key": key } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, data: (await response.json()) as any };
}
async function importFixture(module: string, cells: Record<string, any>) {
  const p = (profiles as Record<string, any>)[module],
    w = new ExcelJS.Workbook(),
    s = w.addWorksheet(p.sheet);
  for (const [cell, label] of Object.entries(p.headers))
    s.getCell(cell).value = String(label);
  for (const [cell, value] of Object.entries(cells))
    s.getCell(cell).value = value;
  return Buffer.from(await w.xlsx.writeBuffer());
}
async function importRequest(
  role: Role,
  path: string,
  bytes: Buffer,
  extra: Record<string, string> = {},
) {
  const s = sessions.get(role)!,
    form = new FormData();
  form.set(
    "file",
    new File([new Uint8Array(bytes)], "fixture.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
  for (const [key, value] of Object.entries(extra)) form.set(key, value);
  const response = await app.request(path, {
    method: "POST",
    headers: { Origin: env.origin, Cookie: s.cookie, "X-CSRF-Token": s.csrf },
    body: form,
  });
  return { status: response.status, data: (await response.json()) as any };
}
function importActor(role: Role = "Manager") {
  return {
    user: {
      id: sessions.get(role)!.id,
      username: `test_${role.toLowerCase()}`,
      name: `Fixture ${role}`,
      email: null,
      role,
      active: true,
      mfaEnabled: canAdmin(role),
      elevated: canAdmin(role),
    },
    requestId: randomUUID(),
  };
}
const fakeArchive = async (
  bytes: Buffer,
  name: string,
  mime: string,
  category: string,
  _record: string | null,
  actor: { id: string; role: string },
  _req: string,
) => {
  const id = randomUUID();
  await pool.query(
    "INSERT INTO crm_lh.files(id,drive_id,name,mime_type,byte_size,sha256,category,actor_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
    [
      id,
      `TEST-${id}`,
      name,
      mime,
      bytes.length,
      "test-hash",
      category,
      actor.id,
    ],
  );
  return {
    id,
    name,
    mime_type: mime,
    byte_size: bytes.length,
    created_at: new Date().toISOString(),
  };
};
test("import API follows role matrix, checks CSRF and protects Configuration with MFA", async () => {
  const bytes = await importFixture("receivables", {
    B3: "Fixture receivable",
    I3: 0,
  });
  for (const role of ROLES) {
    const r = await importRequest(
      role,
      "/api/v1/imports/preview?module=receivables",
      bytes,
    );
    assert.equal(
      r.status,
      canFinance(role) && role !== "Analyst" ? 200 : 403,
      role,
    );
  }
  const config = await importFixture("configuration", {
    D2: "Fixture Product",
  });
  for (const role of ROLES) {
    const r = await importRequest(
      role,
      "/api/v1/imports/preview?module=configuration",
      config,
    );
    assert.equal(r.status, canAdmin(role) ? 200 : 403, role);
  }
  const s = sessions.get("Manager")!;
  const denied = await app.request("/api/v1/imports/preview?module=leads", {
    method: "POST",
    headers: { Origin: env.origin, Cookie: s.cookie },
  });
  assert.equal(denied.status, 403);
  await pool.query("UPDATE crm_lh.users SET mfa_enabled=false WHERE id=$1", [
    s.id,
  ]);
  assert.equal(
    (
      await importRequest(
        "Manager",
        "/api/v1/imports/preview?module=configuration",
        config,
      )
    ).status,
    403,
  );
  await pool.query("UPDATE crm_lh.users SET mfa_enabled=true WHERE id=$1", [
    s.id,
  ]);
});
test("missing Drive blocks commit without business writes; source changes and invalid relations are rejected", async () => {
  const bytes = await importFixture("leads", {
      C2: "Import Drive gate fixture",
    }),
    preview = await importRequest(
      "Manager",
      "/api/v1/imports/preview?module=leads",
      bytes,
    );
  assert.equal(preview.status, 200);
  const selected = [{ row: 2, ownerId: sessions.get("Manager")!.id }];
  const before = (
    await pool.query("SELECT count(*)::int AS n FROM crm_lh.records")
  ).rows[0].n;
  const result = await importRequest(
    "Manager",
    `/api/v1/imports/${preview.data.id}/commit?module=leads`,
    bytes,
    { decisions: JSON.stringify(selected), acknowledge: "true" },
  );
  assert.equal(result.status, 503);
  assert.equal(result.data.error.code, "DRIVE_NOT_CONNECTED");
  assert.equal(
    (await pool.query("SELECT count(*)::int AS n FROM crm_lh.records")).rows[0]
      .n,
    before,
  );
  const changed = await importFixture("leads", { C2: "Changed source" });
  await assert.rejects(
    () =>
      commitImport(
        preview.data.id,
        "leads",
        changed,
        selected,
        importActor(),
        fakeArchive,
      ),
    (e) => (e as any).code === "SOURCE_CHANGED",
  );
  const op = await importFixture("potential", { E2: "Missing parent" }),
    p = await importRequest(
      "Manager",
      "/api/v1/imports/preview?module=potential",
      op,
    );
  await assert.rejects(
    () =>
      commitImport(
        p.data.id,
        "potential",
        op,
        selected,
        importActor(),
        fakeArchive,
      ),
    (e) => (e as any).code === "LINK_REQUIRED",
  );
});
test("import commits selected rows atomically, retries safely and deduplicates across batches", async () => {
  const bytes = await importFixture("leads", {
    C2: "Import unique fixture A",
    C3: "Import unique fixture B",
  });
  const p = await importRequest(
      "Manager",
      "/api/v1/imports/preview?module=leads",
      bytes,
    ),
    actor = importActor(),
    selected = [{ row: 2, ownerId: actor.user.id }];
  const first = await commitImport(
    p.data.id,
    "leads",
    bytes,
    selected,
    actor,
    fakeArchive,
  );
  assert.equal(first.summary.imported, 1);
  const retry = await commitImport(
    p.data.id,
    "leads",
    bytes,
    selected,
    actor,
    fakeArchive,
  );
  assert.equal(retry.summary.imported, 1);
  const next = await importRequest(
    "Manager",
    "/api/v1/imports/preview?module=leads",
    bytes,
  );
  assert.equal(next.data.rows[0].duplicate, true);
  assert.equal(next.data.rows[1].duplicate, false);
  const again = await commitImport(
    next.data.id,
    "leads",
    bytes,
    [...selected, { row: 3, ownerId: actor.user.id }],
    actor,
    fakeArchive,
  );
  assert.equal(again.summary.imported, 1);
  assert.equal(again.summary.duplicates, 1);
  const count = await pool.query(
    "SELECT count(*)::int AS n FROM crm_lh.records WHERE title IN ('Import unique fixture A','Import unique fixture B')",
  );
  assert.equal(count.rows[0].n, 2);
  const log = await pool.query(
    "SELECT count(*)::int AS n FROM crm_lh.action_logs WHERE action='import.row' AND detail->>'batch'=ANY($1::text[])",
    [[p.data.id, next.data.id]],
  );
  assert.equal(log.rows[0].n, 2);
  const foreign = await req("QL", `/api/v1/imports/history?module=leads`);
  assert.ok(!foreign.data.items.some((b: any) => b.id === p.data.id));
  await assert.rejects(
    () =>
      commitImport(
        p.data.id,
        "leads",
        bytes,
        selected,
        importActor("QL"),
        fakeArchive,
      ),
    (e) => (e as any).code === "IMPORT_NOT_FOUND",
  );
});
test("legacy Piutang creates opening balance only; duplicate project constraints roll back all rows", async () => {
  const { potential } = await leadAndPotential();
  const deal = await pool.query(
    "INSERT INTO crm_lh.records(id,code,type,title,company,status,owner_id,opportunity_id,created_by) VALUES($1,$2,'deals','Import financial fixture','Fixture company','Legacy Deal',$3,$4,$3) RETURNING *",
    [
      randomUUID(),
      `TEST-DL-${randomUUID()}`,
      sessions.get("Manager")!.id,
      potential.id,
    ],
  );
  const actor = importActor(),
    bytes = await importFixture("receivables", {
      B3: "Fixture company",
      I3: { formula: "0+0", result: 0 },
      G3: 999,
      H3: 5,
    });
  const p = await importRequest(
    "Manager",
    "/api/v1/imports/preview?module=receivables",
    bytes,
  );
  const r = await commitImport(
    p.data.id,
    "receivables",
    bytes,
    [{ row: 3, ownerId: actor.user.id, linkId: deal.rows[0].id }],
    actor,
    fakeArchive,
  );
  assert.equal(r.summary.imported, 1);
  const record = (
    await pool.query(
      "SELECT * FROM crm_lh.records WHERE data->'legacy'->>'batchId'=$1",
      [p.data.id],
    )
  ).rows[0];
  assert.equal(record.amount, "0.00");
  assert.equal(record.status, "Legacy Opening");
  assert.equal(
    (
      await pool.query(
        "SELECT count(*)::int AS n FROM crm_lh.invoices WHERE record_id=$1",
        [record.id],
      )
    ).rows[0].n,
    0,
  );
  const admin = await importFixture("deal-admin", {
      B2: "Fixture company",
      B3: "Fixture company",
    }),
    ap = await importRequest(
      "Manager",
      "/api/v1/imports/preview?module=deal-admin",
      admin,
    );
  await assert.rejects(() =>
    commitImport(
      ap.data.id,
      "deal-admin",
      admin,
      [2, 3].map((row) => ({
        row,
        ownerId: actor.user.id,
        linkId: deal.rows[0].id,
      })),
      actor,
      fakeArchive,
    ),
  );
  assert.equal(
    (
      await pool.query(
        "SELECT count(*)::int AS n FROM crm_lh.records WHERE data->'legacy'->>'batchId'=$1",
        [ap.data.id],
      )
    ).rows[0].n,
    0,
  );
  assert.equal(
    (
      await pool.query(
        "SELECT count(*)::int AS n FROM crm_lh.import_keys WHERE batch_id=$1",
        [ap.data.id],
      )
    ).rows[0].n,
    0,
  );
});
test("Configuration imports reference catalogs without provisioning users or overwriting settings", async () => {
  const actor = importActor(),
    bytes = await importFixture("configuration", {
      A2: "Not a login",
      D2: "Legacy product fixture",
      H5: "Legacy sector fixture",
    }),
    p = await importRequest(
      "Manager",
      "/api/v1/imports/preview?module=configuration",
      bytes,
    );
  const before = (
    await pool.query("SELECT count(*)::int AS n FROM crm_lh.users")
  ).rows[0].n;
  const r = await commitImport(
    p.data.id,
    "configuration",
    bytes,
    p.data.rows.map((r: any) => ({ row: r.row, ownerId: actor.user.id })),
    actor,
    fakeArchive,
  );
  assert.equal(r.summary.imported, 3);
  assert.equal(
    (await pool.query("SELECT count(*)::int AS n FROM crm_lh.users")).rows[0].n,
    before,
  );
  assert.equal(
    (
      await pool.query(
        "SELECT count(*)::int AS n FROM crm_lh.legacy_catalog WHERE batch_id=$1",
        [p.data.id],
      )
    ).rows[0].n,
    3,
  );
});
test("bulk import handles a full All Leads-sized batch and serializes simultaneous attempts", async () => {
  const cells: Record<string, string> = {};
  for (let n = 2; n <= 1117; n++) cells[`C${n}`] = `Bulk synthetic lead ${n}`;
  const bytes = await importFixture("leads", cells),
    p = await importRequest(
      "Manager",
      "/api/v1/imports/preview?module=leads",
      bytes,
    ),
    actor = importActor();
  assert.equal(p.data.rows.length, 1116);
  const selected = p.data.rows.map((r: any) => ({
    row: r.row,
    ownerId: actor.user.id,
  }));
  let unblock!: () => void;
  const gate = new Promise<void>((resolve) => {
    unblock = resolve;
  });
  let entered!: () => void;
  const started = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const blockedArchive: typeof fakeArchive = async (...args) => {
    entered();
    await gate;
    return fakeArchive(...args);
  };
  const first = commitImport(
    p.data.id,
    "leads",
    bytes,
    selected,
    actor,
    blockedArchive,
  );
  await started;
  try {
    await assert.rejects(
      () =>
        commitImport(p.data.id, "leads", bytes, selected, actor, fakeArchive),
      (e) => (e as any).code === "IMPORT_BUSY",
    );
  } finally {
    unblock();
  }
  const result = await first;
  assert.equal(result.summary.imported, 1116);
  assert.equal(
    (
      await pool.query(
        "SELECT count(*)::int AS n FROM crm_lh.records WHERE data->'legacy'->>'batchId'=$1",
        [p.data.id],
      )
    ).rows[0].n,
    1116,
  );
  assert.equal(
    (await pool.query("SELECT count(*)::int AS n FROM crm_lh.import_leases"))
      .rows[0].n,
    0,
  );
});
async function leadAndPotential() {
  const lead = await req(
    "Manager",
    "/api/v1/records/leads",
    { company: "Integration fixture company", source: "Outbound" },
    "POST",
  );
  assert.equal(lead.status, 201);
  const potential = await req(
    "Manager",
    `/api/v1/record/${lead.data.id}/promote`,
    { target: "potential", title: "Integration project" },
    "POST",
    randomUUID(),
  );
  assert.equal(potential.status, 200);
  const updated = await req(
    "Manager",
    `/api/v1/record/${potential.data.id}`,
    {
      version: 1,
      products: ["CorporaTree"],
      needs: "Test project scope",
      amount: "10000000.00",
      authority: "Fixture director",
      timeline: "November 2026",
    },
    "PATCH",
  );
  assert.equal(updated.status, 200);
  return { lead: lead.data, potential: updated.data };
}
test("server rejects restricted pages and APIs for the exact role matrix", async () => {
  for (const role of ROLES) {
    for (const type of ["receivables", "deal-admin"])
      assert.equal(
        (await req(role, `/api/v1/records/${type}`)).status,
        canFinance(role) ? 200 : 403,
        `${role} -> ${type}`,
      );
    assert.equal(
      (await req(role, "/api/v1/admin/settings")).status,
      canAdmin(role) ? 200 : 403,
      `${role} -> configuration`,
    );
    assert.equal(
      (await req(role, "/api/v1/admin/users")).status,
      canAdmin(role) ? 200 : 403,
      `${role} -> users`,
    );
  }
});
test("username login, failed login, CSRF and revocation", async () => {
  const good = await app.request("/api/auth/login", {
    method: "POST",
    headers: { Origin: env.origin, "Content-Type": "application/json" },
    body: JSON.stringify({
      identifier: "test_ql",
      password: "IntegrationTestOnly2026!",
      portal: "user",
    }),
  });
  assert.equal(good.status, 200);
  const bad = await app.request("/api/auth/login", {
    method: "POST",
    headers: { Origin: env.origin, "Content-Type": "application/json" },
    body: JSON.stringify({
      identifier: "test_ql",
      password: "incorrect",
      portal: "user",
    }),
  });
  assert.equal(bad.status, 401);
  const noCsrf = await app.request("/api/v1/records/leads", {
    method: "POST",
    headers: {
      Origin: env.origin,
      Cookie: sessions.get("QL")!.cookie,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ company: "Unsafe", source: "test" }),
  });
  assert.equal(noCsrf.status, 403);
  const token = randomToken();
  const id = randomUUID(),
    user = sessions.get("BD")!;
  await pool.query(
    "INSERT INTO crm_lh.sessions(id,user_id,token_hash,auth_version,csrf_token,portal,expires_at) VALUES($1,$2,$3,0,$4,'user',now()+interval '1 hour')",
    [id, user.id, hashToken(token), "invalid-version"],
  );
  assert.equal(
    (
      await app.request("/api/auth/me", {
        headers: { Cookie: `crm_session=${token}` },
      })
    ).status,
    401,
  );
});
test("optimistic concurrency prevents lost opportunity updates", async () => {
  const { potential } = await leadAndPotential();
  const results = await Promise.all([
    req(
      "Manager",
      `/api/v1/record/${potential.id}`,
      { version: potential.version, temperature: "Warm" },
      "PATCH",
    ),
    req(
      "Manager",
      `/api/v1/record/${potential.id}`,
      { version: potential.version, temperature: "Hot" },
      "PATCH",
    ),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
});
test("won is atomic and idempotent, creates admin + billing draft but no issued AR", async () => {
  const { potential } = await leadAndPotential();
  const payload = {
    version: potential.version,
    amount: "1000.00",
    dealOn: "2026-10-18",
    scope: "Fixture scope",
    proof: "Manager approval fixture",
  };
  const key = randomUUID();
  const first = await req(
    "Manager",
    `/api/v1/record/${potential.id}/won`,
    payload,
    "POST",
    key,
  );
  assert.equal(first.status, 200);
  const repeat = await req(
    "Manager",
    `/api/v1/record/${potential.id}/won`,
    payload,
    "POST",
    key,
  );
  assert.equal(first.data.id, repeat.data.id);
  const count = await pool.query(
    "SELECT type,count(*)::int AS n FROM crm_lh.records WHERE opportunity_id=$1 GROUP BY type",
    [potential.id],
  );
  assert.equal(count.rows.find((r) => r.type === "deals").n, 1);
  assert.equal(count.rows.find((r) => r.type === "deal-admin").n, 1);
  assert.equal(
    count.rows.some((r) => r.type === "receivables"),
    false,
  );
  assert.equal(first.data.data.billingPlan.status, "Draft");
  const mismatch = await req(
    "Manager",
    `/api/v1/record/${potential.id}/won`,
    { ...payload, amount: "2000.00" },
    "POST",
    key,
  );
  assert.equal(mismatch.status, 409);
  // Inject an invalid template to make the child insert fail. The parent must roll back.
  const p2 = (await leadAndPotential()).potential;
  await pool.query(
    "INSERT INTO crm_lh.settings(key,value) VALUES('documents.requiredChecklist','42'::jsonb)",
  );
  const failure = await req(
    "Manager",
    `/api/v1/record/${p2.id}/won`,
    { ...payload, version: p2.version },
    "POST",
    randomUUID(),
  );
  assert.equal(failure.status, 500);
  assert.equal(
    (
      await pool.query(
        "SELECT count(*)::int AS n FROM crm_lh.records WHERE opportunity_id=$1 AND type='deals'",
        [p2.id],
      )
    ).rows[0].n,
    0,
  );
  assert.equal(
    (
      await pool.query("SELECT outcome FROM crm_lh.records WHERE id=$1", [
        p2.id,
      ])
    ).rows[0].outcome,
    "open",
  );
  await pool.query(
    "DELETE FROM crm_lh.settings WHERE key='documents.requiredChecklist'",
  );
});
test("invoice cash settlement serializes concurrent overpayment and reverses exactly once", async () => {
  const { potential } = await leadAndPotential();
  const deal = await req(
    "Manager",
    `/api/v1/record/${potential.id}/won`,
    {
      version: potential.version,
      amount: "1000.00",
      dealOn: "2026-10-18",
      scope: "Fixture scope",
      proof: "Fixture proof",
    },
    "POST",
    randomUUID(),
  );
  assert.equal(deal.status, 200);
  const invoice = await req(
    "Manager",
    "/api/v1/records/receivables",
    {
      dealId: deal.data.id,
      title: "Invoice fixture",
      invoiceNumber: "INV-TEST-" + randomUUID(),
      amount: "1000.00",
      dueOn: "2026-11-18",
    },
    "POST",
  );
  assert.equal(invoice.status, 201);
  assert.equal(
    (
      await req(
        "Manager",
        `/api/v1/record/${invoice.data.id}/issue`,
        {},
        "POST",
        randomUUID(),
      )
    ).status,
    200,
  );
  const payments = await Promise.all(
    [1, 2].map((n) =>
      req(
        "Manager",
        `/api/v1/record/${invoice.data.id}/payment`,
        {
          amount: "700.00",
          reference: `TEST-${n}-${randomUUID()}`,
          receivedOn: "2026-10-18",
        },
        "POST",
        randomUUID(),
      ),
    ),
  );
  assert.deepEqual(payments.map((r) => r.status).sort(), [200, 422]);
  const detail = await req("Manager", `/api/v1/record/${invoice.data.id}`);
  assert.equal(detail.data.record.balance, "300.00");
  const allocation = detail.data.payments.find((r: any) => !r.reversal_of);
  const reverse = await req(
    "Manager",
    `/api/v1/allocations/${allocation.id}/reverse`,
    { reason: "Fixture correction" },
    "POST",
    randomUUID(),
  );
  assert.equal(reverse.status, 200);
  assert.equal(
    (await req("Manager", `/api/v1/record/${invoice.data.id}`)).data.record
      .balance,
    "1000.00",
  );
  assert.equal(
    (
      await req(
        "Manager",
        `/api/v1/allocations/${allocation.id}/reverse`,
        { reason: "Duplicate correction" },
        "POST",
        randomUUID(),
      )
    ).status,
    409,
  );
});
test("audit cannot be edited and records denied/failed/success; config uses versions", async () => {
  const actions = await pool.query(
    "SELECT DISTINCT result FROM crm_lh.action_logs",
  );
  assert.ok(actions.rows.some((r) => r.result === "denied"));
  assert.ok(actions.rows.some((r) => r.result === "failed"));
  assert.ok(actions.rows.some((r) => r.result === "success"));
  await assert.rejects(
    pool.query(
      "UPDATE crm_lh.action_logs SET result='success' WHERE id=(SELECT id FROM crm_lh.action_logs LIMIT 1)",
    ),
    /append-only/,
  );
  const saved = await req(
    "Manager",
    "/api/v1/admin/settings/workspace.name",
    { value: "Fixture Workspace", version: 0, reason: "Fixture config change" },
    "POST",
  );
  assert.equal(saved.status, 200);
  assert.equal(
    (
      await req(
        "Manager",
        "/api/v1/admin/settings/workspace.name",
        {
          value: "Old update",
          version: 0,
          reason: "Concurrent fixture change",
        },
        "POST",
      )
    ).status,
    409,
  );
  const settings = await req("Manager", "/api/v1/admin/settings");
  assert.equal(settings.data.values["workspace.name"].version, 1);
});
test("files never fall back to local storage while Drive is unconfigured", async () => {
  const s = await req("Manager", "/api/v1/drive/status");
  assert.equal(s.data.connected, false);
  const exported = await req(
    "Manager",
    "/api/v1/records/leads/export",
    {},
    "POST",
  );
  assert.equal(exported.status, 503);
  assert.equal(exported.data.error.code, "DRIVE_NOT_CONNECTED");
});
test("admin MFA enrollment, TOTP replay protection and single-use recovery", async () => {
  const id = randomUUID(),
    password = "MfaFixturePassword2026!",
    username = "mfa_fixture";
  await pool.query(
    "INSERT INTO crm_lh.users(id,username,name,role,password_hash) VALUES($1,$2,'MFA Fixture','Manager',$3)",
    [id, username, await hashPassword(password)],
  );
  const login = await app.request("/api/auth/login", {
    method: "POST",
    headers: { Origin: env.origin, "Content-Type": "application/json" },
    body: JSON.stringify({ identifier: username, password, portal: "admin" }),
  });
  assert.equal(login.status, 200);
  const body = (await login.json()) as any,
    cookie = login.headers.get("set-cookie")!.split(";")[0];
  const call = async (path: string, input?: unknown) => {
    const r = await app.request(path, {
      method: input === undefined ? "GET" : "POST",
      headers: {
        Origin: env.origin,
        Cookie: cookie,
        "X-CSRF-Token": body.csrfToken,
        "Content-Type": "application/json",
      },
      ...(input === undefined ? {} : { body: JSON.stringify(input) }),
    });
    return { status: r.status, data: (await r.json()) as any };
  };
  assert.equal((await call("/api/v1/admin/overview")).status, 403);
  const setup = await call("/api/auth/mfa/setup", {});
  assert.equal(setup.status, 200);
  const OTPAuth = await import("otpauth");
  const totp = new OTPAuth.TOTP({
    issuer: "CRM Sales LH",
    label: username,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(setup.data.secret),
  });
  const code = totp.generate(),
    verified = await call("/api/auth/mfa/verify", { code });
  assert.equal(verified.status, 200);
  assert.equal(verified.data.recoveryCodes.length, 8);
  assert.equal((await call("/api/v1/admin/overview")).status, 200);
  assert.equal((await call("/api/auth/mfa/verify", { code })).status, 422);
  const recovery = verified.data.recoveryCodes[0];
  assert.equal(
    (await call("/api/auth/mfa/verify", { code: recovery })).status,
    200,
  );
  assert.equal(
    (await call("/api/auth/mfa/verify", { code: recovery })).status,
    422,
  );
  const log = await pool.query(
    "SELECT detail::text AS detail FROM crm_lh.action_logs WHERE actor_id=$1",
    [id],
  );
  assert.ok(
    log.rows.every(
      (r) =>
        !r.detail.includes(setup.data.secret) && !r.detail.includes(recovery),
    ),
  );
});
test("audit sink insert failure rolls back business mutation", async () => {
  await pool.query(
    "CREATE FUNCTION crm_lh.test_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='record.create' THEN RAISE EXCEPTION 'Injected audit outage'; END IF; RETURN NEW; END; $$",
  );
  await pool.query(
    "CREATE TRIGGER test_fail_audit BEFORE INSERT ON crm_lh.action_logs FOR EACH ROW EXECUTE FUNCTION crm_lh.test_audit_failure()",
  );
  const name = "Atomic audit fixture " + randomUUID();
  const response = await req(
    "Manager",
    "/api/v1/records/leads",
    { company: name, source: "Outbound" },
    "POST",
  );
  assert.equal(response.status, 500);
  assert.equal(
    (
      await pool.query(
        "SELECT count(*)::int AS n FROM crm_lh.records WHERE company=$1",
        [name],
      )
    ).rows[0].n,
    0,
  );
  await pool.query("DROP TRIGGER test_fail_audit ON crm_lh.action_logs");
  await pool.query("DROP FUNCTION crm_lh.test_audit_failure()");
});
test("tracking updates Potential, optional fields clear, and master edits preserve deal snapshot", async () => {
  const { lead, potential } = await leadAndPotential();
  const tracked = await req(
    "Manager",
    "/api/v1/records/tracking",
    {
      opportunityId: potential.id,
      title: "Fixture meeting",
      activityType: "Meeting",
      stageUpdate: "Negotiation",
      nextAction: "Kirim revisi",
    },
    "POST",
  );
  assert.equal(tracked.status, 201);
  const updated = await req("Manager", `/api/v1/record/${potential.id}`);
  assert.equal(updated.data.record.status, "Negotiation");
  assert.equal(updated.data.record.data.nextAction, "Kirim revisi");
  const populated = await req(
    "Manager",
    `/api/v1/record/${potential.id}`,
    {
      version: updated.data.record.version,
      amount: "500.00",
      phone: "+6281234567890",
    },
    "PATCH",
  );
  assert.equal(populated.status, 200);
  const cleared = await req(
    "Manager",
    `/api/v1/record/${potential.id}`,
    {
      version: populated.data.version,
      amount: null,
      phone: "",
      temperature: "Cold",
    },
    "PATCH",
  );
  assert.equal(cleared.status, 200);
  assert.equal(cleared.data.amount, null);
  assert.equal(cleared.data.data.phone, null);
  const qualified = await req(
    "Manager",
    `/api/v1/record/${potential.id}`,
    { version: cleared.data.version, amount: "1000.00" },
    "PATCH",
  );
  const deal = await req(
    "Manager",
    `/api/v1/record/${potential.id}/won`,
    {
      version: qualified.data.version,
      amount: "1000.00",
      dealOn: "2026-10-18",
      scope: "Fixture scope",
      proof: "Fixture proof",
    },
    "POST",
    randomUUID(),
  );
  assert.equal(deal.status, 200);
  const changed = await req(
    "Manager",
    `/api/v1/record/${lead.id}`,
    { version: 1, company: "Updated master company" },
    "PATCH",
  );
  assert.equal(changed.status, 200);
  const current = await req("Manager", `/api/v1/record/${potential.id}`);
  assert.equal(current.data.record.company, "Updated master company");
  assert.equal(
    (await req("Manager", `/api/v1/record/${deal.data.id}`)).data.record
      .company,
    "Integration fixture company",
  );
});
