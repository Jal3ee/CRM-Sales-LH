import { test, expect, type Page } from "@playwright/test";
const user = (role = "Manager") => ({
  id: "11111111-1111-4111-8111-111111111111",
  username: "fixture_manager",
  name: "Maha",
  email: null,
  role,
  active: true,
  mfaEnabled: true,
  elevated: true,
});
async function fixture(page: Page, role = "Manager") {
  let logged = false;
  const records: any[] = [];
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url()),
      path = url.pathname,
      method = route.request().method();
    let data: any = {},
      status = 200;
    if (path === "/api/public")
      data = { name: "CRM Sales LH", databaseReady: true };
    else if (path === "/api/auth/me") {
      if (logged) data = { user: user(role), csrfToken: "fixture-csrf" };
      else {
        status = 401;
        data = { error: { code: "SESSION_REQUIRED", message: "Masuk" } };
      }
    } else if (path === "/api/auth/login") {
      logged = true;
      data = { user: user(role), csrfToken: "fixture-csrf", portal: "user" };
    } else if (path === "/api/auth/logout") {
      logged = false;
      data = { ok: true };
    } else if (path === "/api/v1/catalog")
      data = {
        products: ["CorporaTree", "CollabolaTree", "Gabung Aksi"],
        sources: ["Outbound", "Referral"],
        stages: [
          "Pre-Meeting",
          "Initial Meeting",
          "Proposal Sent",
          "Negotiation",
          "LOI",
          "CS/MoU",
        ],
        users: [user(role)],
        workspaceName: "CRM Sales LH",
        timezone: "Asia/Makassar",
      };
    else if (path === "/api/v1/imports/history") data = { items: [] };
    else if (path === "/api/v1/imports/preview")
      data = {
        id: "22222222-2222-4222-8222-222222222222",
        sheet: "All Leads",
        skipped: 90,
        columns: { A: "No", B: "Company ID", C: "Nama Perusahaan" },
        summary: { errors: 1 },
        users: [user(role)],
        rows: [
          {
            row: 2,
            title: "Import fixture company",
            company: "Import fixture company",
            owner: "Legacy PIC",
            amount: null,
            issues: ["PIC lama perlu dipilih."],
            errors: [],
            data: {},
            raw: {
              C: { label: "Nama Perusahaan", value: "Import fixture company" },
            },
          },
          {
            row: 3,
            title: "",
            company: "",
            owner: "",
            amount: null,
            issues: [],
            errors: ["Identitas perusahaan kosong."],
            data: {},
            raw: { M: { label: "Catatan", value: "Orphan note" } },
          },
        ],
      };
    else if (path.endsWith("/commit")) {
      status = 503;
      data = {
        error: {
          code: "DRIVE_NOT_CONNECTED",
          message:
            "Hubungkan Google Drive dari Pengaturan → Integrasi terlebih dahulu.",
        },
      };
    } else if (path === "/api/v1/notifications") data = { items: [] };
    else if (path === "/api/v1/dashboard")
      data = {
        counts: { leads: records.length, potential: 0, documents: 0, deals: 0 },
        pending: [],
        recent: [],
        wonValue: "0.00",
        receivables: ["QL", "CL", "BD"].includes(role) ? null : "0.00",
        drive: { connected: false },
      };
    else if (path.startsWith("/api/v1/records/") && method === "GET")
      data = {
        items: records.filter((r) => r.type === path.split("/").at(-1)),
        total: records.length,
        page: 1,
        limit: 50,
      };
    else if (path.startsWith("/api/v1/records/") && method === "POST") {
      const body = route.request().postDataJSON();
      const record = {
        ...body,
        id: crypto.randomUUID(),
        code: "LD-00001",
        type: "leads",
        title: body.company,
        company: body.company,
        status: "Baru",
        outcome: "open",
        amount: null,
        owner_id: user().id,
        owner_name: "Maha",
        due_on: null,
        data: body,
        version: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      records.push(record);
      data = record;
      status = 201;
    } else if (path.startsWith("/api/v1/record/"))
      data = {
        record: records[0],
        timeline: [
          {
            id: "1",
            summary: "Lead dibuat",
            actor_name: "Maha",
            created_at: new Date().toISOString(),
          },
        ],
        files: [],
        linked: [],
        payments: [],
      };
    else if (path === "/api/v1/search") data = { items: records };
    else if (path === "/api/v1/drive/status")
      data = { connected: false, configured: false };
    else if (path === "/api/v1/admin/overview")
      data = { users: 1, actions: 36, errors: 0, files: 0 };
    else if (path === "/api/v1/admin/logs") data = { items: [], total: 0 };
    else if (path === "/api/v1/reports") data = { groups: [] };
    else data = { ok: true };
    await route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(data),
    });
  });
}
async function login(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Username atau email").fill("fixture_manager");
  await page
    .getByLabel("Password", { exact: true })
    .fill("FixturePassword2026!");
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /Selamat datang, Maha/ }),
  ).toBeVisible();
}
test("login and desktop dashboard show useful empty states without page errors", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await fixture(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page);
  await expect(page.getByText("Ruang untuk peluang baru")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Pengaturan", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/dashboard-light.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});
test("lead form saves, list refreshes, drawer opens and Escape closes", async ({
  page,
}) => {
  await fixture(page);
  await login(page);
  await page
    .getByRole("link", { name: "All Leads", exact: true })
    .first()
    .click();
  await page
    .getByRole("button", { name: "Tambah lead", exact: true })
    .first()
    .click();
  await page
    .getByLabel("Perusahaan / organisasi")
    .fill("PT Kolaborasi Nusantara");
  await page
    .getByRole("combobox", { name: "Source awal", exact: true })
    .click();
  await page.getByRole("option", { name: "Referral", exact: true }).click();
  await expect(page.getByLabel("PIC klien", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("WhatsApp", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Email klien", { exact: true })).toHaveCount(0);
  await expect(
    page.getByLabel("Tindak lanjut berikutnya", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByLabel("Tanggal tindak lanjut", { exact: true }),
  ).toHaveCount(0);

  await page.getByRole("button", { name: "Simpan lead", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /PT Kolaborasi Nusantara/ }).first(),
  ).toBeVisible();
  await page
    .getByRole("button", { name: /PT Kolaborasi Nusantara/ })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Buat Potential", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
test("QL has no restricted navigation and deep links are refused by UI gate", async ({
  page,
}) => {
  await fixture(page, "QL");
  await login(page);
  await expect(
    page.getByRole("link", { name: "Piutang", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Admin Dokumen", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Pengaturan", exact: true }),
  ).toHaveCount(0);
  await page.goto("/receivables");
  await expect(
    page.getByText("Role kamu tidak memiliki akses ke halaman ini."),
  ).toBeVisible();
  await page.goto("/admin/overview");
  await expect(
    page.getByText("Role kamu tidak memiliki akses Admin Console."),
  ).toBeVisible();
});
test("dark mobile layout stays within viewport, navigation works and reduced motion applies", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => localStorage.setItem("crm-theme", "dark"));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await fixture(page);
  await login(page);
  expect(
    await page.evaluate(() => document.documentElement.dataset.theme),
  ).toBe("dark");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Buka navigasi" }).click();
  await expect(
    page.getByRole("navigation", { name: "Navigasi utama" }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Potential", exact: true })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: /Potential/ }).first(),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/potential-mobile-dark.png",
    fullPage: true,
  });
});
test("logout clears the observed session and prevents returning to cached workspace", async ({
  page,
}) => {
  await fixture(page);
  await login(page);
  await page.getByRole("button", { name: "Menu profil", exact: true }).click();
  await page.getByRole("button", { name: "Keluar", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Masuk ke workspace" }),
  ).toBeVisible();
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Masuk ke workspace" }),
  ).toBeVisible();
});

test("Excel import previews, blocks invalid rows, keeps source details and reports missing Drive", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await fixture(page);
  await login(page);
  await page.goto("/leads");
  await page.getByRole("button", { name: "Impor Excel" }).click();
  const wizard = page.getByRole("dialog", {
    name: "Impor All Leads",
    exact: true,
  });
  await wizard.getByLabel("File Excel untuk impor").setInputFiles({
    name: "CRM Sales 2026 - All Leads.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from("fixture"),
  });
  await wizard.getByRole("button", { name: "Preview data" }).click();
  await expect(
    wizard.getByText("Import fixture company", { exact: true }),
  ).toBeVisible();
  await expect(wizard.getByLabel("Pilih baris 3")).toBeDisabled();
  await expect(
    wizard.getByRole("button", { name: "Impor 0 baris", exact: true }),
  ).toBeDisabled();
  await wizard
    .getByRole("button", { name: "Lihat seluruh data" })
    .first()
    .click();
  const raw = page.getByRole("dialog", { name: "Data sumber · baris 2" });
  await expect(
    raw.getByText("Import fixture company", { exact: true }),
  ).toBeVisible();
  await raw.getByRole("button", { name: "Tutup dialog" }).click();
  await wizard.getByRole("button", { name: "Pilih semua yang valid" }).click();
  await expect(wizard.getByLabel("Pilih baris 2")).toBeChecked();
  await wizard.getByLabel(/Saya sudah memeriksa/).check();
  await page.screenshot({
    path: "test-results/import-preview-desktop.png",
    animations: "disabled",
    fullPage: true,
  });
  await wizard
    .getByRole("button", { name: "Impor 1 baris", exact: true })
    .click();
  await expect(wizard.getByRole("alert")).toContainText(
    "Hubungkan Google Drive",
  );
  await expect(wizard.getByLabel("Pilih baris 2")).toBeChecked();
  expect(errors).toEqual([]);
});
test("import mobile dark stays within viewport and Analyst cannot access write controls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => localStorage.setItem("crm-theme", "dark"));
  await fixture(page);
  await login(page);
  await page.goto("/leads");
  await page.getByRole("button", { name: "Impor Excel" }).click();
  const wizard = page.getByRole("dialog", {
    name: "Impor All Leads",
    exact: true,
  });
  await expect(
    wizard.getByText("Pilih file Excel", { exact: true }),
  ).toBeVisible();
  expect(
    await wizard.evaluate(
      (el) => el.getBoundingClientRect().right <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/import-mobile-dark.png",
    animations: "disabled",
    fullPage: true,
  });
  await wizard.getByRole("button", { name: "Tutup dialog" }).click();
  await fixture(page, "Analyst");
  await page.goto("/login");
  await login(page);
  await page.goto("/leads");
  await expect(page.getByRole("button", { name: "Impor Excel" })).toHaveCount(
    0,
  );
});

test("bento forms, compact confirmations and persistent sidebar controls", async ({
  page,
}) => {
  await fixture(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page);
  await page.getByRole("button", { name: "Sembunyikan sidebar" }).click();
  await expect(
    page.getByRole("button", { name: "Tampilkan sidebar" }),
  ).toBeFocused();
  await expect(page.locator(".main-layout")).toHaveCSS("margin-left", "0px");
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Tampilkan sidebar" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Tampilkan sidebar" }).click();
  await expect(
    page.getByRole("button", { name: "Sembunyikan sidebar" }),
  ).toBeFocused();
  await page
    .getByRole("link", { name: "All Leads", exact: true })
    .first()
    .click();
  await page
    .getByRole("button", { name: "Tambah lead", exact: true })
    .first()
    .click();
  await expect(page.getByText("Otomatis setelah disimpan")).toHaveCount(0);
  await page.getByLabel("Perusahaan / organisasi").fill("Unsaved dummy");
  await page.getByRole("button", { name: "Batal", exact: true }).click();
  const confirm = page.locator(".confirmation-dialog");
  await expect(confirm).toBeVisible();
  const head = await confirm.locator(".dialog-head").boundingBox();
  const actions = await confirm.locator(".confirmation-actions").boundingBox();
  expect(actions!.y - (head!.y + head!.height)).toBeLessThan(2);
  const buttons = confirm.locator(".confirmation-actions button");
  const left = await buttons.nth(0).boundingBox(),
    right = await buttons.nth(1).boundingBox();
  expect(right!.x - left!.x - left!.width).toBeGreaterThan(40);
  await page.screenshot({
    path: "test-results/bento-confirmation.png",
    animations: "disabled",
  });
  await confirm.getByRole("button", { name: "Kembali", exact: true }).click();
  await expect(page.getByLabel("Perusahaan / organisasi")).toHaveValue(
    "Unsaved dummy",
  );
  await page.getByRole("button", { name: "Batal", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(confirm).toHaveCount(0);
  await expect(page.getByLabel("Perusahaan / organisasi")).toHaveValue(
    "Unsaved dummy",
  );
  await page.getByRole("button", { name: "Batal", exact: true }).click();
  await page.locator(".confirmation-actions button").last().click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .getByRole("link", { name: "Potential", exact: true })
    .first()
    .click();
  await page
    .getByRole("button", { name: /Buat Potential/i })
    .first()
    .click();
  await page.getByRole("tab", { name: /Tahap|Pipeline|Tindak/ }).click();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const stage = page.getByRole("combobox", { name: /Stage/, exact: false });
    const intensity = page.getByRole("combobox", {
      name: "Intensity",
      exact: true,
    });
    await expect(stage).toHaveAttribute("aria-required", "true");
    await expect(intensity).toHaveAttribute("aria-required", "true");
    const a = await stage.boundingBox(),
      b = await intensity.boundingBox();
    expect(Math.abs(a!.y - b!.y)).toBeLessThan(2);
    expect(b!.x).toBeGreaterThan(a!.x + a!.width);
    await page.screenshot({ path: `test-results/bento-pipeline-${width}.png` });
  }
});

test("report bento cards render valid, bounded layouts in light and mobile dark", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error" && /HTML|nest|hydration/i.test(m.text()))
      errors.push(m.text());
  });
  await fixture(page);
  await page.route("**/api/v1/reports?*", (route) =>
    route.fulfill({
      json: {
        totals: {
          records: 12,
          won: 2,
          overdue: 1,
          won_value: 125000000,
          outstanding: 25000000,
        },
        salespeople: [],
        groups: [
          {
            module: "potential",
            total: 8,
            rows: [
              { status: "Initial Meeting", count: 5 },
              { status: "Proposal Sent", count: 3 },
            ],
          },
          { module: "leads", total: 4, rows: [{ status: "New", count: 4 }] },
          { module: "outbound", total: 0, rows: [] },
        ],
        stages: [],
        dateBasis: "entered",
        generatedAt: "2026-10-19T00:00:00Z",
      },
    }),
  );
  await login(page);
  await page.goto("/reports");
  await expect(page.locator(".report-metric")).toHaveCount(6);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    if (width === 1440)
      await expect(page.locator(".main-layout")).toHaveCSS(
        "margin-left",
        "236px",
      );
    if (width === 390)
      await page.evaluate(
        () => (document.documentElement.dataset.theme = "dark"),
      );
    await expect(page.locator(".report-module")).toHaveCount(3);
    const bounds = await page
      .locator(".report-module,.report-metric")
      .evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right, width: innerWidth };
        }),
      );
    for (const b of bounds) {
      expect(b.left).toBeGreaterThanOrEqual(0);
      expect(b.right).toBeLessThanOrEqual(b.width);
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `test-results/bento-report-${width}.png`,
      fullPage: true,
      animations: "disabled",
    });
  }
  expect(errors).toEqual([]);
});

test("one form surface uses field columns without nested cards on desktop, phone and landscape", async ({
  page,
}) => {
  await fixture(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await login(page);
  await page.goto("/leads");
  await page
    .getByRole("button", { name: "Tambah lead", exact: true })
    .first()
    .click();
  await expect(page.locator(".record-input-grid")).toHaveCount(1);
  await expect(page.locator(".record-form .form-bento-card")).toHaveCount(0);
  const [company, owner] = await page
    .locator("#field-company,#owner")
    .evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { y: r.y, width: r.width };
      }),
    );
  expect(Math.abs(company.y - owner.y)).toBeLessThan(2);
  expect(company.width).toBeGreaterThan(owner.width * 1.5);
  await page.screenshot({
    path: "test-results/single-form-desktop.png",
    animations: "disabled",
  });
  for (const size of [
    { width: 375, height: 812 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(size);
    await page.evaluate(
      () => (document.documentElement.dataset.theme = "dark"),
    );
    const submit = page.getByRole("button", {
      name: "Simpan lead",
      exact: true,
    });
    await expect(submit).toBeInViewport();
    const fields = await page
      .locator(
        '.record-input-grid input,.record-input-grid button[role="combobox"]',
      )
      .evaluateAll((els) =>
        els
          .filter((el) => el.getBoundingClientRect().width > 0)
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { left: r.left, right: r.right };
          }),
      );
    for (const r of fields) {
      expect(r.left).toBeGreaterThanOrEqual(0);
      expect(r.right).toBeLessThanOrEqual(size.width);
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `test-results/single-form-${size.width}-dark.png`,
      animations: "disabled",
    });
  }
});
test("stagnant and rotten indicators remain visible with accessible filters on desktop and mobile", async ({
  page,
}) => {
  await fixture(page);
  const record = {
    id: "22222222-2222-4222-8222-222222222222",
    code: "OPP-HEALTH",
    type: "potential",
    title: "Dummy aging project",
    company: "Dummy health company",
    status: "Pre-Meeting",
    outcome: "open",
    amount: "10000",
    owner_id: user().id,
    owner_name: "Maha",
    created_at: new Date().toISOString(),
    stage_entered_at: new Date().toISOString(),
    data: { temperature: "Cold" },
    version: 1,
    health: {
      stagnant_days: 8,
      rotten_days: 20,
      stagnant: true,
      rotten: true,
      stagnant_threshold: 7,
      rotten_threshold: 14,
      last_activity_at: "2026-09-29T00:00:00Z",
    },
  };
  await page.route("**/api/v1/records/potential**", (r) =>
    r.fulfill({ json: { items: [record], total: 1, page: 1, limit: 50 } }),
  );
  await page.route("**/api/v1/pipeline**", (r) =>
    r.fulfill({
      json: {
        items: [record],
        counts: [{ status: "Pre-Meeting", n: 1 }],
        stages: ["Pre-Meeting", "Initial Meeting"],
        pageSize: 20,
      },
    }),
  );
  await login(page);
  await page.goto("/potential");
  await expect(
    page.getByText("Stagnant 8 hari", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Rotten 20 hari", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Filter lanjutan/ }).click();
  await page
    .getByRole("combobox", { name: "Kesehatan peluang", exact: true })
    .click();
  await page
    .getByRole("option", { name: "Rotten — tanpa aktivitas", exact: true })
    .click();
  await page.getByRole("button", { name: /Terapkan/ }).click();
  await expect(page).toHaveURL(/health=rotten/);
  await page.goto("/tracking?health=rotten");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(
      page.getByText("Stagnant 8 hari", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Rotten 20 hari", { exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 2,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `.local/qa-v06/health-${width}.png`,
      animations: "disabled",
    });
  }
});
