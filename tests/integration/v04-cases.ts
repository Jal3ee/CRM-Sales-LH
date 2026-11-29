import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
export function registerV04Tests(ctx: any) {
  const { req, pool, sessions, app, env } = ctx;
  const actor = (): any => ({
    user: { id: sessions.get("Manager").id, role: "Manager" },
    requestId: randomUUID(),
  });
  const path = (id: string) => `/api/v1/projects/${id}`;
  async function pair() {
    const lead = await req(
      "Manager",
      "/api/v1/records/leads",
      {
        company: `Dummy v04 ${randomUUID().slice(0, 8)}`,
        source: "Outbound",
        city: "Makassar",
      },
      "POST",
    );
    assert.equal(lead.status, 201);
    const potential = await req(
      "Manager",
      "/api/v1/records/potential",
      {
        leadId: lead.data.id,
        title: "Dummy separate project",
        funnel: "Prospect",
        temperature: "Cold",
        phone: "0812 3456 7890",
      },
      "POST",
    );
    assert.equal(potential.status, 201);
    return { lead: lead.data, potential: potential.data };
  }
  test("v04 companies have derived direction, controlled cities, normalized contact and one-to-many project entry weeks", async () => {
    const { lead, potential } = await pair();
    assert.equal(potential.data.phone, "+6281234567890");
    assert.equal(lead.data.direction, "Outbound");
    assert.match(lead.code, /^LD-/);
    assert.match(potential.code, /^OPP-/);
    assert.ok(potential.entered_at >= lead.entered_at);
    assert.match(potential.entered_week, /^W\d{2}$/);
    assert.ok(potential.entered_week_year >= 2026);
    const second = await req(
      "Manager",
      "/api/v1/records/potential",
      { leadId: lead.id, title: "Second independent project" },
      "POST",
    );
    assert.equal(second.status, 201);
    assert.notEqual(second.data.id, potential.id);
    assert.notEqual(second.data.code, potential.code);
    assert.equal(second.data.company, lead.company);
    assert.equal(
      (
        await req(
          "Manager",
          "/api/v1/records/leads",
          {
            company: "Illegal date",
            source: "Outbound",
            enteredOn: "2000-01-01",
          },
          "POST",
        )
      ).status,
      422,
    );
    assert.equal(
      (
        await req(
          "Manager",
          "/api/v1/records/leads",
          {
            company: "Illegal city",
            source: "Outbound",
            city: "Free typed city",
          },
          "POST",
        )
      ).status,
      422,
    );
    assert.equal(
      (
        await req(
          "Manager",
          `/api/v1/record/${potential.id}`,
          { version: potential.version, phone: "123abc" },
          "PATCH",
        )
      ).status,
      422,
    );
    const inbound = await req(
      "Manager",
      "/api/v1/records/leads",
      { company: "Dummy inbound", source: "Meta Ads" },
      "POST",
    );
    assert.equal(inbound.data.data.direction, "Inbound");
    await pool.query(
      "UPDATE crm_lh.records SET entered_at='2000-01-01',entered_week='W99' WHERE id=$1",
      [potential.id],
    );
    const current = (await req("Manager", `/api/v1/record/${potential.id}`))
      .data.record;
    assert.equal(current.entered_at, potential.entered_at);
    assert.equal(current.entered_week, potential.entered_week);
    const outbound = await req(
      "Manager",
      "/api/v1/records/outbound",
      {
        company: "Dummy outreach",
        contact: "Dummy Client",
        linkedin: "https://www.linkedin.com/in/dummy",
        phone: "6281234567890",
        contactStatus: "Connected",
        status: "Interest",
      },
      "POST",
    );
    assert.equal(outbound.status, 201);
    assert.equal(outbound.data.status, "Interest");
    assert.equal(outbound.data.data.contactStatus, "Connected");
    assert.ok(outbound.data.entered_week);
    assert.equal(
      (
        await req(
          "Manager",
          `/api/v1/record/${outbound.data.id}`,
          { version: outbound.data.version, status: "Negotiation" },
          "PATCH",
        )
      ).status,
      422,
    );
  });
  test("v04 stage and intensity are independent, both required, and Warm remains BANT protected", async () => {
    let { potential: p } = await pair();
    let result = await req(
      "Manager",
      `/api/v1/record/${p.id}/stage`,
      { version: p.version, stage: "Negotiation", temperature: "Cold" },
      "POST",
    );
    assert.equal(result.status, 200);
    assert.equal(result.data.data.temperature, "Cold");
    p = result.data;
    result = await req(
      "Manager",
      `/api/v1/record/${p.id}/stage`,
      { version: p.version, stage: "Negotiation", temperature: "Warm" },
      "POST",
    );
    assert.equal(result.status, 422);
    const s = sessions.get("Manager");
    const missing = await app.request(`/api/v1/record/${p.id}/stage`, {
      method: "POST",
      headers: {
        Origin: env.origin,
        Cookie: s.cookie,
        "X-CSRF-Token": s.csrf,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ version: p.version, stage: "LOI" }),
    });
    assert.equal(missing.status, 422);
    result = await req(
      "Manager",
      `/api/v1/record/${p.id}/stage`,
      {
        version: p.version,
        stage: "Negotiation",
        temperature: "Warm",
        bant: {
          amount: "15000000.25",
          authority: "Client Director",
          needs: "Dummy verified program",
          timeline: "December 2026",
        },
      },
      "POST",
    );
    assert.equal(result.status, 200);
    assert.equal(result.data.data.temperature, "Warm");
    const detail = (await req("Manager", `/api/v1/record/${p.id}`)).data;
    assert.equal(detail.record.status, "Negotiation");
    assert.ok(
      detail.stages.some(
        (h: any) => h.to_temperature === "Warm" && h.to_stage === "Negotiation",
      ),
    );
  });
  test("v04 stage history paginates back to project creation without gaps", async () => {
    const { potential: p } = await pair();
    assert.match(p.id, /^[0-9a-f-]{36}$/);
    await pool.query(
      `DO $block$ BEGIN FOR i IN 1..55 LOOP UPDATE crm_lh.records SET status=CASE WHEN status='Pre-Meeting' THEN 'Initial Meeting' ELSE 'Pre-Meeting' END,version=version+1,updated_at=now() WHERE id='${p.id}'::uuid; END LOOP; END $block$;`,
    );
    const first = await req("Manager", path(p.id) + "/history");
    assert.equal(first.status, 200);
    assert.equal(first.data.items.length, 50);
    assert.ok(first.data.nextCursor);
    const second = await req(
      "Manager",
      path(p.id) + "/history?cursor=" + first.data.nextCursor,
    );
    assert.equal(second.status, 200);
    assert.equal(second.data.items.length, 6);
    assert.equal(second.data.nextCursor, null);
    const all = [...first.data.items, ...second.data.items];
    assert.equal(new Set(all.map((r) => r.id)).size, 56);
    assert.equal(all.at(-1).from_stage, null);
    assert.equal(
      (await req("Manager", path(p.id) + "/history?cursor=invalid")).status,
      422,
    );
  });
  test("v04 meetings retain schedules/results, use version guards and safe retryable Calendar IDs", async () => {
    const { potential: p } = await pair();
    const body = {
      purpose: "Initial Meeting",
      title: "Dummy kickoff",
      clientName: "Dummy Client",
      startsAt: "2026-10-01T10:00:00+08:00",
      endsAt: "2026-10-01T11:00:00+08:00",
      timezone: "Asia/Makassar",
      attendees: [{ email: "dummy@example.com" }],
      notes: "Synthetic only",
      status: "Scheduled",
    };
    assert.equal(
      (
        await req(
          "Manager",
          path(p.id) + "/meetings",
          { ...body, endsAt: body.startsAt },
          "POST",
        )
      ).status,
      422,
    );
    const m = await req("Manager", path(p.id) + "/meetings", body, "POST");
    assert.equal(m.status, 201);
    assert.match(m.data.calendar_event_id, /^[0-9a-v]{5,}$/);
    assert.equal(
      (await req("Analyst", path(p.id) + "/meetings", body, "POST")).status,
      403,
    );
    assert.equal(
      (
        await req(
          "Manager",
          path(p.id) + `/meetings/${m.data.id}`,
          { ...body, version: 99 },
          "PATCH",
        )
      ).status,
      409,
    );
    const completed = await req(
      "Manager",
      path(p.id) + `/meetings/${m.data.id}`,
      { ...body, status: "Completed", version: m.data.version },
      "PATCH",
    );
    assert.equal(completed.status, 200);
    assert.ok(completed.data.completed_at);
    const { syncMeeting } = await import("../../src/server/project-workspace");
    let seen: any;
    const synced = await syncMeeting(
      p.id,
      m.data.id,
      { version: completed.data.version, sendInvites: true },
      actor(),
      async (meeting, invites) => {
        seen = { meeting, invites };
        return {
          id: meeting.calendar_event_id,
          htmlLink: "https://calendar.google.com/calendar/event?eid=dummy",
        };
      },
    );
    assert.equal(synced.calendar_state, "synced");
    assert.equal(seen.invites, true);
    assert.equal(seen.meeting.calendar_event_id, m.data.calendar_event_id);
    const detail = (await req("Manager", `/api/v1/record/${p.id}`)).data;
    assert.equal(detail.meetings.length, 1);
    assert.equal(detail.record.status, "Pre-Meeting");
    assert.ok(
      detail.timeline.some((e: any) => e.action === "meeting.calendar.synced"),
    );
  });
  test("v04 Google Calendar adapter handles duplicate event retry and keeps OAuth state provider-specific", async () => {
    const { encrypt } = await import("../../src/server/security");
    const { writeCalendarEvent } = await import("../../src/server/calendar");
    await pool.query(
      "INSERT INTO crm_lh.integrations(provider,encrypted_credentials,metadata) VALUES('google_calendar',$1,'{}')",
      [
        encrypt(
          JSON.stringify({
            accessToken: "synthetic-calendar-token",
            refreshToken: "synthetic",
            expiresAt: Date.now() + 600000,
          }),
        ),
      ],
    );
    const original = globalThis.fetch;
    const calls: any[] = [];
    try {
      globalThis.fetch = (async (url: any, init: any) => {
        calls.push({
          url: String(url),
          method: init.method,
          body: JSON.parse(init.body),
        });
        return new Response(
          JSON.stringify(
            calls.length === 1
              ? { error: "duplicate" }
              : { id: "abc12345", htmlLink: "https://calendar.google.com/" },
          ),
          {
            status: calls.length === 1 ? 409 : 200,
            headers: { "Content-Type": "application/json" },
          },
        );
      }) as any;
      await writeCalendarEvent(
        {
          id: randomUUID(),
          record_id: randomUUID(),
          calendar_event_id: "abc12345",
          title: "Synthetic",
          client_name: "Dummy",
          notes: "",
          location: "",
          starts_at: "2026-10-01T02:00:00Z",
          ends_at: "2026-10-01T03:00:00Z",
          timezone: "Asia/Makassar",
          attendees: [{ email: "dummy@example.com" }],
          status: "Cancelled",
        },
        true,
      );
      assert.equal(calls[0].method, "POST");
      assert.equal(calls[1].method, "PATCH");
      assert.match(
        calls[1].url,
        /abc12345\?sendUpdates=all(&conferenceDataVersion=1)?$/,
      );
      assert.equal(calls[1].body.status, "cancelled");
      assert.equal(calls[1].body.start.timeZone, "Asia/Makassar");
      assert.equal(calls[1].body.id, undefined);
      globalThis.fetch = (async () => {
        throw new TypeError("Synthetic network interruption");
      }) as any;
      await assert.rejects(
        () =>
          writeCalendarEvent(
            {
              id: randomUUID(),
              record_id: randomUUID(),
              calendar_event_id: "abc12345",
              title: "Dummy",
              client_name: "Dummy",
              notes: "",
              location: "",
              starts_at: "2026-10-01T02:00:00Z",
              ends_at: "2026-10-01T03:00:00Z",
              timezone: "Asia/Makassar",
              attendees: [],
              status: "Scheduled",
            },
            false,
          ),
        (e: any) => e.code === "CALENDAR_SYNC_FAILED",
      );
    } finally {
      globalThis.fetch = original;
      await pool.query(
        "DELETE FROM crm_lh.integrations WHERE provider='google_calendar'",
      );
    }
    const start = await req("Manager", "/api/v1/calendar/connect");
    assert.equal(start.status, 200);
    const authUrl = new URL(start.data.url);
    assert.equal(
      authUrl.searchParams.get("scope"),
      "https://www.googleapis.com/auth/calendar.events",
    );
    assert.match(
      authUrl.searchParams.get("redirect_uri")!,
      /calendar\/callback$/,
    );
    const wrong = await req(
      "Manager",
      `/api/v1/drive/callback?state=${authUrl.searchParams.get("state")}&code=dummy`,
    );
    assert.equal(wrong.status, 403);
  });
  test("v04 Proposal and LoI require request date then scoped Drive file before immutable sent timestamp", async () => {
    const { potential: p } = await pair();
    const root = path(p.id) + "/proposals";
    assert.equal(
      (
        await req(
          "Manager",
          root,
          { kind: "Proposal", requestedOn: "" },
          "POST",
        )
      ).status,
      422,
    );
    assert.equal(
      (
        await req(
          "Manager",
          root,
          { kind: "Proposal", requestedOn: "2099-01-01" },
          "POST",
        )
      ).status,
      422,
    );
    for (const kind of ["Proposal", "LoI"]) {
      const proposal = await req(
        "Manager",
        root,
        { kind, requestedOn: "2026-10-01", notes: "Synthetic proposal" },
        "POST",
      );
      assert.equal(proposal.status, 201);
      const cmd = root + `/${proposal.data.id}/command`;
      assert.equal(
        (
          await req(
            "Manager",
            cmd,
            { version: proposal.data.version, action: "send" },
            "POST",
          )
        ).status,
        422,
      );
      const file = randomUUID();
      await pool.query(
        "INSERT INTO crm_lh.files(id,record_id,drive_id,name,mime_type,byte_size,sha256,category,actor_id) VALUES($1,$2,$3,'Synthetic.pdf','application/pdf',1,'dummy','document',$4)",
        [file, p.id, randomUUID(), sessions.get("Manager").id],
      );
      const attached = await req(
        "Manager",
        cmd,
        { version: proposal.data.version, action: "attach", fileId: file },
        "POST",
      );
      assert.equal(attached.status, 200);
      const sent = await req(
        "Manager",
        cmd,
        { version: attached.data.version, action: "send" },
        "POST",
      );
      assert.equal(sent.status, 200);
      assert.ok(sent.data.sent_at);
      assert.equal(sent.data.status, "Sent");
      assert.equal(sent.data.file_id, file);
      assert.equal(
        (
          await req(
            "Manager",
            root + `/${proposal.data.id}`,
            { version: sent.data.version, kind, requestedOn: "2026-09-01" },
            "PATCH",
          )
        ).status,
        409,
      );
    }
    const detail = (await req("Manager", `/api/v1/record/${p.id}`)).data;
    assert.equal(detail.proposals.length, 2);
    assert.ok(detail.timeline.some((e: any) => e.action === "proposal.send"));
  });
  test("v04 handover Partial/Full retains CL target and automatic immutable history independently of PIC edits", async () => {
    const { potential: p } = await pair();
    const edited = await req(
      "Manager",
      `/api/v1/record/${p.id}`,
      { version: p.version, ownerId: sessions.get("BD").id },
      "PATCH",
    );
    assert.equal(edited.status, 200);
    assert.equal(edited.data.handover_at, null);
    const root = path(p.id) + "/handover";
    assert.equal(
      (
        await req(
          "Manager",
          root,
          {
            version: edited.data.version,
            status: "Full",
            closerId: sessions.get("Manager").id,
            reason: "Dummy illegal closer",
          },
          "POST",
        )
      ).status,
      422,
    );
    const partial = await req(
      "Manager",
      root,
      {
        version: edited.data.version,
        status: "Partial",
        closerId: sessions.get("CL").id,
        reason: "Dummy collaborate with CL",
      },
      "POST",
    );
    assert.equal(partial.status, 200);
    assert.equal(partial.data.owner_id, sessions.get("BD").id);
    assert.ok(partial.data.handover_at);
    const full = await req(
      "Manager",
      root,
      {
        version: partial.data.version,
        status: "Full",
        closerId: sessions.get("CL").id,
        reason: "Dummy complete handover",
      },
      "POST",
    );
    assert.equal(full.status, 200);
    assert.equal(full.data.owner_id, sessions.get("CL").id);
    assert.equal(full.data.data.handoverStatus, "Full");
    const detail = (await req("Manager", `/api/v1/record/${p.id}`)).data;
    assert.equal(detail.handovers.length, 2);
    await assert.rejects(() =>
      pool.query("DELETE FROM crm_lh.handover_history WHERE record_id=$1", [
        p.id,
      ]),
    );
  });
}
