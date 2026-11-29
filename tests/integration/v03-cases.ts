import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes, createHash } from "node:crypto";
export function registerV03Tests(ctx: any) {
  const { pool, req, sessions, leadAndPotential, app, env } = ctx;
  const actor = () => ({
    user: { id: sessions.get("Manager").id, role: "Manager" },
    requestId: randomUUID(),
  });
  const route = (id: string, suffix = "") =>
    `/api/v1/record/${id}${suffix ? "/" + suffix : ""}`;
  async function cold() {
    const lead = await req(
      "Manager",
      "/api/v1/records/leads",
      {
        company: `Dummy qualification ${randomUUID().slice(0, 8)}`,
        source: "Outbound",
      },
      "POST",
    );
    assert.equal(lead.status, 201);
    const op = await req(
      "Manager",
      route(lead.data.id, "promote"),
      { target: "potential", title: "Dummy qualification project" },
      "POST",
      randomUUID(),
    );
    assert.equal(op.status, 200);
    return op.data;
  }
  const bant = {
    amount: "2500000.25",
    authority: "Dummy procurement director",
    needs: "Dummy program specification",
    timeline: "November 2026",
  };
  test("BANT gates Warm/Hot across kanban, edit and database, and failed moves are atomic", async () => {
    const op = await cold();
    assert.equal(op.data.temperature, "Cold");
    assert.ok(op.stage_entered_at);
    assert.ok(op.sla_due_at);
    const fail = await req(
      "Manager",
      route(op.id, "stage"),
      { version: op.version, stage: "Initial Meeting", temperature: "Warm" },
      "POST",
    );
    assert.equal(fail.status, 422);
    assert.equal(fail.data.error.code, "BANT_REQUIRED");
    const badEdit = await req(
      "Manager",
      route(op.id),
      { version: op.version, temperature: "Warm" },
      "PATCH",
    );
    assert.equal(badEdit.status, 422);
    await assert.rejects(() =>
      pool.query(
        "UPDATE crm_lh.records SET data=jsonb_set(data,'{temperature}','\"Warm\"') WHERE id=$1",
        [op.id],
      ),
    );
    const changed = await req(
      "Manager",
      route(op.id, "stage"),
      {
        version: op.version,
        stage: "Initial Meeting",
        temperature: "Warm",
        bant,
      },
      "POST",
    );
    assert.equal(changed.status, 200);
    assert.equal(changed.data.data.temperature, "Warm");
    assert.equal(changed.data.amount, "2500000.25");
    const clear = await req(
      "Manager",
      route(op.id),
      { version: changed.data.version, authority: "" },
      "PATCH",
    );
    assert.equal(clear.status, 422);
    const stale = await req(
      "Manager",
      route(op.id, "stage"),
      { version: op.version, stage: "Proposal Sent" },
      "POST",
    );
    assert.equal(stale.status, 409);
    const current = (await req("Manager", route(op.id))).data;
    assert.equal(current.record.status, "Initial Meeting");
    assert.equal(current.stages.length, 2);
    assert.equal(current.stages[0].actor_id, sessions.get("Manager").id);
    assert.equal(current.stages[0].source, "tracking.kanban");
    const backward = await req(
      "Manager",
      route(op.id, "stage"),
      {
        version: current.record.version,
        stage: "Pre-Meeting",
        bant: { ...bant, amount: "999.00" },
      },
      "POST",
    );
    assert.equal(backward.status, 422);
    assert.equal(
      (await req("Manager", route(op.id))).data.record.amount,
      "2500000.25",
    );
  });
  test("pipeline progression, handover, terminal timestamps and filtered salesperson reports stay synchronized", async () => {
    const { potential } = await leadAndPotential();
    let r = potential;
    for (const stage of [
      "Initial Meeting",
      "Proposal Sent",
      "Negotiation",
      "LOI",
      "CS/MoU",
    ]) {
      const result = await req(
        "Manager",
        route(r.id, "stage"),
        { version: r.version, stage, temperature: "Hot" },
        "POST",
      );
      assert.equal(result.status, 200);
      r = result.data;
      assert.equal(r.status, stage);
    }
    assert.equal(r.data.temperature, "Hot");
    const hand = await req(
      "Manager",
      route(r.id, "handover"),
      {
        version: r.version,
        ownerId: sessions.get("CL").id,
        reason: "Dummy handover to closer",
      },
      "POST",
    );
    assert.equal(hand.status, 200);
    assert.ok(hand.data.handover_at);
    const deal = await req(
      "Manager",
      route(r.id, "won"),
      {
        version: hand.data.version,
        amount: "5000000.50",
        dealOn: "2026-10-19",
        scope: "Dummy scope for signed deal",
        proof: "Dummy agreement reference",
      },
      "POST",
      randomUUID(),
    );
    assert.equal(deal.status, 200);
    const final = (await req("Manager", route(r.id))).data;
    assert.equal(final.record.status, "Deal");
    assert.equal(final.record.outcome, "won");
    assert.ok(final.record.closed_at);
    assert.equal(final.record.sla_due_at, null);
    assert.ok(
      final.stages.some(
        (h: any) =>
          h.to_owner === sessions.get("CL").id && h.from_owner !== h.to_owner,
      ),
    );
    const report = await req(
      "Manager",
      `/api/v1/reports?owner=${sessions.get("CL").id}&q=Integration%20fixture`,
    );
    assert.equal(report.status, 200);
    assert.ok(
      report.data.salespeople.every((p: any) => p.id === sessions.get("CL").id),
    );
    assert.ok(report.data.salespeople.some((p: any) => p.won >= 1));
    assert.deepEqual(
      report.data.groups.find((g: any) => g.module === "tracking").rows,
      report.data.groups.find((g: any) => g.module === "potential").rows,
    );
    assert.equal(
      (await req("Manager", "/api/v1/records/leads?sort=company;DROP%20TABLE"))
        .status,
      422,
    );
    assert.equal(
      (await req("Manager", "/api/v1/reports?from=2026-12-01&to=2026-01-01"))
        .status,
      422,
    );
  });
  test("lost and rejected keep explicit reasons, timestamps, stopped SLA and reopen history", async () => {
    for (const outcome of ["lost", "rejected"]) {
      const r = await cold();
      const close = await req(
        "Manager",
        route(r.id, "outcome"),
        {
          version: r.version,
          outcome,
          category: "Lainnya",
          reason: "Dummy closure decision",
        },
        "POST",
      );
      assert.equal(close.status, 200);
      assert.equal(
        close.data.status,
        outcome === "lost" ? "Lost Deal" : "Rejected",
      );
      assert.ok(close.data.closed_at);
      assert.ok(close.data[outcome === "lost" ? "lost_at" : "rejected_at"]);
      assert.equal(close.data.sla_due_at, null);
      const reopen = await req(
        "Manager",
        route(r.id, "outcome"),
        {
          version: close.data.version,
          outcome: "open",
          reason: "Dummy reopen approval",
        },
        "POST",
      );
      assert.equal(reopen.status, 200);
      assert.equal(reopen.data.status, "Pre-Meeting");
      assert.equal(reopen.data.closed_at, null);
      assert.ok(reopen.data.sla_due_at);
    }
  });
  test("archive/restore, controlled catalogs and all list filters preserve data and relations", async () => {
    assert.equal(
      (
        await req(
          "Manager",
          "/api/v1/records/leads",
          { company: "Invalid source dummy", source: "Arbitrary source" },
          "POST",
        )
      ).status,
      422,
    );
    const created = await req(
      "Manager",
      "/api/v1/records/leads",
      { company: "Archive unique dummy", source: "Outbound", channel: "Email" },
      "POST",
    );
    assert.equal(created.status, 201);
    const archived = await req(
      "Manager",
      route(created.data.id, "archive"),
      { version: created.data.version, reason: "Dummy archive for regression" },
      "POST",
    );
    assert.equal(archived.status, 200);
    assert.equal(
      (await req("Manager", "/api/v1/records/leads?q=Archive%20unique%20dummy"))
        .data.total,
      0,
    );
    assert.equal(
      (
        await req(
          "Manager",
          "/api/v1/records/leads?q=Archive%20unique%20dummy&archive=archived",
        )
      ).data.total,
      1,
    );
    assert.equal(
      (
        await req(
          "QL",
          route(created.data.id, "restore"),
          {
            version: archived.data.version,
            reason: "Dummy unauthorized restore",
          },
          "POST",
        )
      ).status,
      403,
    );
    const blocked = await req(
      "Manager",
      route(created.data.id, "promote"),
      { target: "potential", title: "Must not promote archived lead" },
      "POST",
      randomUUID(),
    );
    assert.equal(blocked.status, 422);
    const restored = await req(
      "Manager",
      route(created.data.id, "restore"),
      { version: archived.data.version, reason: "Dummy restore approval" },
      "POST",
    );
    assert.equal(restored.status, 200);
    assert.equal(restored.data.archived_at, null);
    const pair = await leadAndPotential();
    assert.equal(
      (
        await req(
          "Manager",
          route(pair.lead.id, "archive"),
          {
            version: pair.lead.version,
            reason: "Dummy attempt with dependencies",
          },
          "POST",
        )
      ).status,
      422,
    );
    const filtered = await req(
      "Manager",
      "/api/v1/records/leads?source=Outbound&sort=company&direction=asc&limit=25",
    );
    assert.equal(filtered.status, 200);
    assert.equal(filtered.data.limit, 25);
    assert.ok(
      filtered.data.items.every((r: any) => r.data.source === "Outbound"),
    );
  });
  test("dummy deal → admin → invoice → cash works; financial edits, void and amendments keep invariants", async () => {
    const { potential } = await leadAndPotential();
    const deal = await req(
      "Manager",
      route(potential.id, "won"),
      {
        version: potential.version,
        amount: "10000.50",
        dealOn: "2026-10-19",
        scope: "Dummy financial scope",
        proof: "Dummy signed reference",
      },
      "POST",
      randomUUID(),
    );
    assert.equal(deal.status, 200);
    const admin = (
      await pool.query(
        "SELECT * FROM crm_lh.records WHERE type='deal-admin' AND deal_id=$1",
        [deal.data.id],
      )
    ).rows[0];
    assert.ok(admin);
    const checklist = admin.data.checklist.map((i: any, index: number) => ({
      ...i,
      status: index === 0 ? "completed" : "pending",
    }));
    assert.equal(
      (
        await req(
          "Admin",
          route(admin.id, "checklist"),
          { version: admin.version, checklist },
          "POST",
        )
      ).status,
      200,
    );
    const invoice = await req(
      "Admin",
      "/api/v1/records/receivables",
      {
        dealId: deal.data.id,
        title: "Dummy invoice",
        invoiceNumber: `DUMMY-${randomUUID()}`,
        amount: "1000.25",
        dueOn: "2026-11-01",
      },
      "POST",
    );
    assert.equal(invoice.status, 201);
    const draftEdit = await req(
      "Admin",
      route(invoice.data.id, "financial-details"),
      {
        version: invoice.data.version,
        title: "Dummy edited invoice",
        ownerId: sessions.get("Admin").id,
        amount: "1200.25",
        dueOn: "2026-11-02",
        notes: "Dummy note",
        reason: "Dummy invoice correction",
      },
      "POST",
    );
    assert.equal(draftEdit.status, 200);
    const issued = await req(
      "Admin",
      route(invoice.data.id, "issue"),
      {},
      "POST",
      randomUUID(),
    );
    assert.equal(issued.status, 200);
    const badEdit = await req(
      "Admin",
      route(invoice.data.id, "financial-details"),
      {
        version: issued.data.version,
        title: "Dummy edited invoice",
        ownerId: sessions.get("Admin").id,
        amount: "2000.00",
        reason: "Dummy invalid edit",
      },
      "POST",
    );
    assert.equal(badEdit.status, 422);
    const cash = await req(
      "Admin",
      route(invoice.data.id, "payment"),
      {
        amount: "100.25",
        reference: `DUMMY-BANK-${randomUUID()}`,
        receivedOn: "2026-10-19",
      },
      "POST",
      randomUUID(),
    );
    assert.equal(cash.status, 200);
    const current = (await req("Admin", route(invoice.data.id))).data.record;
    assert.equal(current.balance, "1100.00");
    assert.equal(
      (
        await req(
          "Admin",
          route(invoice.data.id, "void"),
          { version: current.version, reason: "Dummy invalid void with cash" },
          "POST",
        )
      ).status,
      422,
    );
    assert.equal(
      (
        await req(
          "Admin",
          route(invoice.data.id, "archive"),
          { version: current.version, reason: "Dummy invalid archive" },
          "POST",
        )
      ).status,
      422,
    );
    const amendment = await req(
      "Manager",
      route(deal.data.id, "financial-details"),
      {
        version: deal.data.version,
        title: deal.data.title,
        ownerId: deal.data.owner_id,
        amount: "9000.50",
        notes: "Dummy amendment note",
        reason: "Dummy agreed change",
      },
      "POST",
    );
    assert.equal(amendment.status, 200);
    assert.equal(
      (
        await pool.query(
          "SELECT count(*)::int AS n FROM crm_lh.deal_amendments WHERE deal_id=$1",
          [deal.data.id],
        )
      ).rows[0].n,
      1,
    );
  });
  test("intern invitation, scoped login, expiry and role restrictions are enforced server-side", async () => {
    const invite = await req(
      "Manager",
      "/api/v1/admin/users",
      {
        username: `intern_${randomUUID().slice(0, 8)}`,
        name: "Dummy intern",
        role: "QL",
        accountType: "intern",
        mentorId: sessions.get("Manager").id,
        accessExpiresAt: new Date(Date.now() + 86400000).toISOString(),
      },
      "POST",
    );
    assert.equal(invite.status, 201);
    const token = new URL(invite.data.activationUrl).searchParams.get("token");
    const activation = await app.request("/api/auth/activate", {
      method: "POST",
      headers: { Origin: env.origin, "Content-Type": "application/json" },
      body: JSON.stringify({ token, password: "InternDummyOnly2026!" }),
    });
    assert.equal(activation.status, 200);
    const u = (
      await pool.query("SELECT * FROM crm_lh.users WHERE id=$1", [
        invite.data.id,
      ])
    ).rows[0];
    const login = await app.request("/api/auth/login", {
      method: "POST",
      headers: { Origin: env.origin, "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: u.username,
        password: "InternDummyOnly2026!",
        portal: "intern",
      }),
    });
    assert.equal(login.status, 200);
    const auth = (await login.json()) as any,
      cookie = login.headers.get("set-cookie")!.split(";")[0];
    assert.equal(auth.user.accountType, "intern");
    async function intern(path: string, body?: unknown) {
      const response = await app.request(path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          Origin: env.origin,
          Cookie: cookie,
          "X-CSRF-Token": auth.csrfToken,
          "Content-Type": "application/json",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: response.status, data: (await response.json()) as any };
    }
    const own = await intern("/api/v1/records/leads", {
      company: "Dummy intern own lead",
      source: "Outbound",
    });
    assert.equal(own.status, 201);
    const list = await intern("/api/v1/records/leads");
    assert.equal(list.data.total, 1);
    assert.ok(list.data.items.every((r: any) => r.owner_id === u.id));
    const reports = await intern("/api/v1/reports");
    assert.ok(reports.data.salespeople.every((p: any) => p.id === u.id));
    assert.equal(reports.data.totals.outstanding, null);
    assert.equal((await intern("/api/v1/records/receivables")).status, 403);
    assert.equal((await intern("/api/v1/records/deals")).status, 403);
    const other = await leadAndPotential();
    assert.equal((await intern(route(other.potential.id))).status, 403);
    assert.equal(
      (
        await intern("/api/v1/records/leads", {
          company: "Dummy illegal assignment",
          source: "Outbound",
          ownerId: sessions.get("Manager").id,
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await req(
          "Manager",
          `/api/v1/admin/users/${u.id}`,
          { role: "Manager", active: true },
          "PATCH",
        )
      ).status,
      422,
    );
    const externalFile = randomUUID();
    await pool.query(
      "INSERT INTO crm_lh.files(id,drive_id,name,mime_type,byte_size,sha256,category,actor_id) VALUES($1,$2,'Dummy export','text/csv',1,'test','export:leads',$3)",
      [externalFile, randomUUID(), sessions.get("Manager").id],
    );
    assert.equal(
      (await intern(`/api/v1/drive/files/${externalFile}/download`)).status,
      403,
    );
    await pool.query("UPDATE crm_lh.users SET active=false WHERE id=$1", [
      sessions.get("Manager").id,
    ]);
    try {
      assert.equal((await intern("/api/auth/me")).status, 401);
    } finally {
      await pool.query("UPDATE crm_lh.users SET active=true WHERE id=$1", [
        sessions.get("Manager").id,
      ]);
    }
    await pool.query(
      "UPDATE crm_lh.users SET access_expires_at=now()-interval '1 minute' WHERE id=$1",
      [u.id],
    );
    assert.equal((await intern("/api/auth/me")).status, 401);
  });
  test("backup completion requires Drive readback and daily retries deduplicate", async () => {
    const { runDailyBackup } = await import("../../src/server/backups");
    const previous = process.env.BACKUP_ENCRYPTION_KEY;
    process.env.BACKUP_ENCRYPTION_KEY = randomBytes(32).toString("hex");
    let captured: Buffer = Buffer.alloc(0),
      uploads = 0;
    const archive = async (bytes: Buffer) => {
      captured = bytes;
      uploads++;
      const id = randomUUID();
      await pool.query(
        "INSERT INTO crm_lh.files(id,drive_id,name,mime_type,byte_size,sha256,category,actor_id) VALUES($1,$2,'Dummy backup','application/octet-stream',$3,$4,'backup',$5)",
        [
          id,
          randomUUID(),
          bytes.length,
          createHash("sha256").update(bytes).digest("hex"),
          sessions.get("Manager").id,
        ],
      );
      return { id };
    };
    try {
      await assert.rejects(
        () =>
          runDailyBackup(sessions.get("Manager").id, archive as any, async () =>
            Buffer.from("corrupt"),
          ),
        (e: any) => e.code === "BACKUP_HASH",
      );
      assert.equal(
        (await pool.query("SELECT status FROM crm_lh.backup_runs")).rows[0]
          .status,
        "failed",
      );
      const completed = await runDailyBackup(
        sessions.get("Manager").id,
        archive as any,
        async () => captured,
      );
      assert.equal(completed.status, "completed");
      const duplicate = await runDailyBackup(
        sessions.get("Manager").id,
        archive as any,
        async () => captured,
      );
      assert.equal(duplicate.id, completed.id);
      assert.equal(duplicate.alreadyScheduled, true);
      assert.equal(uploads, 2);
      const logs = await req(
        "Manager",
        "/api/v1/admin/logs?q=backup.completed&direction=asc",
      );
      assert.equal(logs.status, 200);
      assert.ok(
        logs.data.items.every((r: any) => r.action === "backup.completed"),
      );
    } finally {
      if (previous === undefined) delete process.env.BACKUP_ENCRYPTION_KEY;
      else process.env.BACKUP_ENCRYPTION_KEY = previous;
    }
  });
  test("encrypted backup detects tampering, preserves exact decimals and restores only into a new isolated schema", async () => {
    const { captureSnapshot, packBackup, unpackBackup, restoreIsolated } =
      await import("../../src/server/backups");
    const old = process.env.BACKUP_ENCRYPTION_KEY;
    process.env.BACKUP_ENCRYPTION_KEY = randomBytes(32).toString("hex");
    const target = `crm_lh_test_restore${randomUUID().replaceAll("-", "").slice(0, 12)}`;
    try {
      const snapshot = await captureSnapshot(),
        bytes = packBackup(snapshot),
        decoded = unpackBackup(bytes);
      assert.ok(!bytes.includes(Buffer.from("Dummy intern")));
      assert.equal(decoded.recordCount, snapshot.recordCount);
      assert.ok(!("sessions" in decoded.tables));
      assert.ok(decoded.tables.records.some((r) => r.amount === "1200.25"));
      const tampered = Buffer.from(bytes);
      tampered[tampered.length - 1] ^= 1;
      assert.throws(() => unpackBackup(tampered));
      await assert.rejects(
        () => restoreIsolated(decoded, "crm_lh"),
        (e) => (e as any).code === "RESTORE_TARGET",
      );
      const result = await restoreIsolated(decoded, target);
      assert.equal(result.records, snapshot.recordCount);
      assert.equal(result.sessionsRestored, false);
      assert.equal(
        (
          await pool.query(
            `SELECT count(*)::int AS n FROM "${target}".stage_history`,
          )
        ).rows[0].n,
        snapshot.tables.stage_history.length,
      );
    } finally {
      await pool.query(`DROP SCHEMA IF EXISTS "${target}" CASCADE`);
      if (old === undefined) delete process.env.BACKUP_ENCRYPTION_KEY;
      else process.env.BACKUP_ENCRYPTION_KEY = old;
    }
  });
}
