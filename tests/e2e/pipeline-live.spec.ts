import { test, expect, type Page, type Locator } from "@playwright/test";
import * as OTPAuth from "otpauth";
async function pick(page: Page, label: string, value: string, scope?: Locator) {
  await (scope || page)
    .getByRole("combobox", { name: label, exact: true })
    .click();
  await page.getByRole("option", { name: value, exact: true }).click();
}
async function login(page: Page, intern = false) {
  await page.goto(intern ? "/intern/login" : "/login");
  await page
    .getByLabel("Username atau email")
    .fill(intern ? "browser_intern" : "browser_manager");
  await page
    .getByLabel("Password", { exact: true })
    .fill("BrowserDummyOnly2026!");
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /Selamat datang/ }),
  ).toBeVisible();
}
test("real dummy workflow: controlled source, BANT drag gate, qualification, Deal, invoice and Admin", async ({
  page,
}) => {
  const errors: string[] = [],
    dialogs: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => {
    dialogs.push(d.type());
    void d.dismiss();
  });
  await page.setViewportSize({ width: 1500, height: 1000 });
  await login(page);
  await page.goto("/leads");
  await page.getByRole("button", { name: "Tambah lead", exact: true }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Perusahaan / organisasi").fill("Dummy UI Sales Flow");
  await pick(page, "Source awal", "Outbound", form);
  await form.getByRole("button", { name: "Simpan lead", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .getByRole("button", { name: /Dummy UI Sales Flow/ })
    .first()
    .click();
  await page
    .getByRole("button", { name: "Buat Potential", exact: true })
    .click();
  const promote = page.getByRole("dialog", { name: "Teruskan ke Potential" });
  await promote
    .getByLabel("Nama proyek / subjek")
    .fill("Dummy UI Program November");
  await promote.getByRole("button", { name: /Teruskan ke Potential/ }).click();
  await expect(
    page.getByRole("button", { name: "Edit", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goto("/tracking");
  await expect(
    page.getByRole("heading", { name: "Leads Tracking" }),
  ).toBeVisible();
  const pre = page.getByRole("region", { name: "Tahap Pre-Meeting" });
  const handle = page.getByRole("button", {
    name: "Geser Dummy UI Program November",
  });
  const target = page.getByRole("region", { name: "Tahap Initial Meeting" });
  const a = await handle.boundingBox(),
    b = await target.boundingBox();
  expect(a && b).toBeTruthy();
  const persistedMove = page.waitForResponse(
    (response) =>
      response.url().endsWith("/stage") &&
      response.request().method() === "POST" &&
      response.status() === 200,
  );
  await page.mouse.move(a!.x + a!.width / 2, a!.y + a!.height / 2);
  await page.mouse.down();
  await page.mouse.move(a!.x + 15, a!.y + 10, { steps: 4 });
  await page.mouse.move(b!.x + b!.width / 2, b!.y + 150, { steps: 20 });
  await page.mouse.up();
  await persistedMove;
  await expect(
    target.getByText("Dummy UI Program November", { exact: true }),
  ).toBeVisible();
  await expect(target.getByText("Cold", { exact: true })).toBeVisible();
  await target.getByRole("button", { name: "Ubah tahap" }).click();
  const move = page.getByRole("dialog", {
    name: "Perpindahan tahap & kualifikasi",
  });
  await expect(move).toBeVisible();
  await pick(page, "Intensity tujuan", "Warm", move);
  await move.getByLabel("BANT Budget (Rp)", { exact: true }).fill("5000000.50");
  await move
    .getByLabel("BANT Authority", { exact: true })
    .fill("Dummy Procurement Director");
  await move
    .getByLabel("BANT Needs", { exact: true })
    .fill("Dummy program delivery");
  await move.getByLabel("BANT Timeline", { exact: true }).fill("November 2026");
  await move.getByRole("button", { name: "Simpan perpindahan" }).click();
  await expect(move).toHaveCount(0);
  await expect(
    target.getByText("Dummy UI Program November", { exact: true }),
  ).toBeVisible();
  await expect(target.getByText("Warm", { exact: true })).toBeVisible();
  await page.screenshot({
    path: "test-results/live-pipeline.png",
    fullPage: true,
    animations: "disabled",
  });
  await target.getByRole("button", { name: "Ubah tahap" }).click();
  const choose = page.getByRole("dialog", {
    name: "Perpindahan tahap & kualifikasi",
  });
  await pick(page, "Tahap tujuan", "CS/MoU", choose);
  await pick(page, "Intensity tujuan", "Hot", choose);
  await choose.getByRole("button", { name: "Simpan perpindahan" }).click();
  await expect(choose).toHaveCount(0);
  await page.goto("/potential");
  await page
    .getByRole("button", { name: /Dummy UI Program November/ })
    .first()
    .click();
  const detail = page.getByRole("dialog").first();
  await expect(detail.getByText("CS/MoU", { exact: true })).toBeVisible();
  await detail.getByRole("button", { name: "Edit", exact: true }).click();
  const edit = page.getByRole("dialog", {
    name: "Edit potential",
    exact: true,
  });
  await edit.getByLabel("CorporaTree", { exact: true }).check();
  await edit.getByRole("button", { name: "Simpan perubahan" }).click();
  await expect(edit).toHaveCount(0);
  await detail
    .getByRole("button", { name: "Kualifikasi BANT", exact: true })
    .click();
  await detail.getByRole("button", { name: "Edit BANT", exact: true }).click();
  const bantEdit = page.getByRole("dialog", {
    name: "Edit potential",
    exact: true,
  });
  await expect(
    bantEdit.getByLabel("Authority / pengambil keputusan"),
  ).toBeVisible();
  await bantEdit
    .getByRole("button", { name: "Simpan perubahan", exact: true })
    .click();
  await expect(bantEdit).toHaveCount(0);
  await detail.getByRole("button", { name: "Meeting", exact: true }).click();
  await detail
    .getByRole("button", { name: "Tambah meeting", exact: true })
    .click();
  const meeting = page.getByRole("dialog", {
    name: "Jadwalkan meeting",
    exact: true,
  });
  await meeting
    .getByLabel("Nama PIC client", { exact: true })
    .fill("Dummy Procurement Director");
  await meeting.getByLabel("Email peserta meeting").fill("dummy@example.com");
  await meeting.getByLabel("Meeting mulai", { exact: true }).click();
  await page.getByRole("button", { name: "Hari ini", exact: true }).click();
  await pick(page, "Jam", "10");
  await page.getByRole("button", { name: "Selesai", exact: true }).click();
  await meeting.getByLabel("Meeting selesai", { exact: true }).click();
  await page.getByRole("button", { name: "Hari ini", exact: true }).click();
  await pick(page, "Jam", "11");
  await page.getByRole("button", { name: "Selesai", exact: true }).click();
  await meeting
    .getByRole("button", { name: "Simpan meeting", exact: true })
    .click();
  await expect(meeting).toHaveCount(0);
  await expect(
    detail.getByRole("heading", { name: /Initial Meeting/ }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/v04-meeting-card.png",
    fullPage: true,
    animations: "disabled",
  });
  await detail
    .getByRole("button", { name: "Proposal / LoI", exact: true })
    .click();
  await expect(
    detail.getByLabel("Lampiran Proposal", { exact: true }),
  ).toHaveCount(0);
  await detail
    .getByRole("button", { name: "Catat request", exact: true })
    .click();
  const proposal = page.getByRole("dialog", {
    name: "Request proposal / LoI",
    exact: true,
  });
  await proposal.getByLabel("Tanggal client request", { exact: true }).click();
  await page.getByRole("button", { name: "Hari ini", exact: true }).click();
  await proposal
    .getByRole("button", { name: "Simpan request", exact: true })
    .click();
  await expect(proposal).toHaveCount(0);
  await expect(
    detail.getByLabel("Lampiran Proposal", { exact: true }),
  ).toHaveCount(1);
  await expect(
    detail.getByRole("button", { name: "Konfirmasi pengiriman", exact: true }),
  ).toBeDisabled();
  await detail
    .getByRole("button", { name: "Handover & closing", exact: true })
    .click();
  await pick(page, "Status handover", "Partial", detail);
  await pick(page, "CL penerima", "Dummy Closer", detail);
  await detail
    .getByLabel("Catatan handover", { exact: true })
    .fill("Dummy partial handover UI");
  await detail
    .getByRole("button", { name: "Simpan handover", exact: true })
    .click();
  await expect(
    detail
      .locator(".timeline")
      .getByText("Dummy partial handover UI", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/v04-handover-card.png",
    fullPage: true,
    animations: "disabled",
  });
  await detail
    .getByRole("button", { name: "Riwayat tahap", exact: true })
    .click();
  await expect(
    detail.getByText("tracking.kanban", { exact: false }).first(),
  ).toBeVisible();
  await detail.getByRole("button", { name: "Ringkasan", exact: true }).click();
  await detail
    .getByRole("button", { name: "Setujui deal", exact: true })
    .click();
  const won = page.getByRole("dialog", { name: "Setujui & buat Sales Deal" });
  await won
    .getByLabel("Referensi bukti persetujuan / waiver manager")
    .fill("Dummy UI agreement reference");
  await won.getByRole("button", { name: "Setujui & buat Sales Deal" }).click();
  await expect(won).toHaveCount(0);
  await page.goto("/deals");
  await page
    .getByRole("button", { name: /Dummy UI Program November/ })
    .first()
    .click();
  await page.getByRole("button", { name: "Buat tagihan", exact: true }).click();
  const invoice = page.getByRole("dialog", {
    name: "Buat tagihan",
    exact: true,
  });
  await invoice.getByLabel(/Nilai tagihan/).fill("1500000.25");
  await invoice.getByRole("button", { name: /Simpan tagihan/ }).click();
  await expect(invoice).toHaveCount(0);
  await page.goto("/receivables");
  await page
    .getByRole("button", { name: /Dummy UI Program November/ })
    .first()
    .click();
  await page
    .getByRole("button", { name: "Terbitkan tagihan", exact: true })
    .click();
  const issue = page.getByRole("dialog", {
    name: "Terbitkan tagihan",
    exact: true,
  });
  await issue
    .getByRole("button", { name: "Terbitkan tagihan", exact: true })
    .click();
  await expect(issue).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Verifikasi pembayaran" }),
  ).toBeVisible();
  await page.goto("/deal-admin");
  await page
    .getByRole("button", { name: /Dummy UI Program November/ })
    .first()
    .click();
  const admin = page.getByRole("dialog");
  const first = admin.locator(".checklist [role=combobox]").first();
  await first.click();
  await page.getByRole("option", { name: "Selesai", exact: true }).click();
  await admin.getByRole("button", { name: "Simpan checklist" }).click();
  await expect(admin.getByText(/1 dari/)).toBeVisible();
  await page.goto("/reports");
  await expect(
    page.getByRole("heading", { name: "Laporan Sales" }),
  ).toBeVisible();
  await expect(
    page.getByText("Dummy Manager", { exact: true }).first(),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/live-sales-report.png",
    fullPage: true,
    animations: "disabled",
  });
  expect(dialogs).toEqual([]);
  expect(errors).toEqual([]);
  expect(
    await page
      .locator(
        "select:visible,input[type=date]:visible,input[type=datetime-local]:visible",
      )
      .count(),
  ).toBe(0);
});
test("intern login scopes real data and advanced date controls use the application calendar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("crm-theme", "dark"));
  await login(page, true);
  await expect(
    page.getByRole("button", { name: "Impor Excel", exact: true }),
  ).toHaveCount(0);
  await page.goto("/leads");
  await expect(
    page.getByText("Dummy UI Sales Flow", { exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: /Filter lanjutan/ }).click();
  await page.getByLabel("Filter mulai", { exact: true }).click();
  await expect(page.getByRole("grid", { name: "Pilih tanggal" })).toBeVisible();
  await page.getByRole("button", { name: "Hari ini", exact: true }).click();
  await page.getByRole("button", { name: "Terapkan filter" }).click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.locator("h1").click();
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({
    path: "test-results/live-intern-mobile-dark.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.goto("/receivables");
  await expect(
    page.getByText("Role kamu tidak memiliki akses ke halaman ini."),
  ).toBeVisible();
});

test("admin MFA, temporary invitation and searchable user console work in the browser", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page);
  await page.goto("/admin/users");
  await expect(
    page.getByRole("heading", { name: "Verifikasi dua langkah" }),
  ).toBeVisible();
  const otp = new OTPAuth.TOTP({
    issuer: "CRM Sales LH",
    label: "dummy",
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32("JBSWY3DPEHPK3PXP"),
  });
  await page.getByLabel("Kode authenticator / recovery").fill(otp.generate());
  await page.getByRole("button", { name: "Verifikasi", exact: true }).click();
  await expect(page).toHaveURL(/admin\/overview/);
  await page.goto("/admin/users");
  await page.getByRole("button", { name: "Undang user", exact: true }).click();
  const modal = page.getByRole("dialog", { name: "Undang anggota tim" });
  await pick(page, "Jenis akun", "Magang \u00b7 akses sementara", modal);
  await modal
    .getByLabel("Nama lengkap", { exact: true })
    .fill("Dummy New Intern");
  await modal.getByLabel("Username", { exact: true }).fill("dummy_new_intern");
  await pick(page, "Pembimbing magang", "Dummy Manager", modal);
  await modal.getByLabel("Akses magang berakhir").click();
  await page
    .getByRole("button", { name: "Bulan berikutnya", exact: true })
    .click();
  await page.getByRole("gridcell").filter({ hasText: /^15$/ }).click();
  await modal
    .getByRole("button", { name: "Buat undangan", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Tautan aktivasi / reset" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByLabel("Cari anggota tim").fill("dummy_new_intern");
  await expect(
    page.getByRole("cell", { name: "dummy_new_intern", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Kelola akses", exact: true }).click();
  const access = page.getByRole("dialog", { name: "Akses Dummy New Intern" });
  await access.getByLabel("Edit masa akses").click();
  await page.getByRole("button", { name: "Kosongkan", exact: true }).click();
  await expect(access).toBeVisible();
  await page.keyboard.press("Escape");
  expect(errors).toEqual([]);
});
