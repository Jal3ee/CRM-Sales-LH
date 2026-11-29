import { normalizePhone, validPhone } from "../shared/crm-fields";
import ExcelJS from "exceljs";
import yauzl from "yauzl";
import { SaxesParser } from "saxes";
import { createHash } from "node:crypto";
import profiles from "../shared/import-profiles.json";
import { AppError } from "./context";
import { getModule } from "../shared/modules";
import type { ModuleKey } from "../shared/permissions";
export const importProfiles = profiles as Record<
  string,
  {
    module: string;
    file: string;
    sheet: string;
    headerRow: number;
    headers: Record<string, string>;
  }
>;
export const norm = (s: unknown) =>
  String(s ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("id");
export type ImportRow = {
  row: number;
  title: string;
  company: string;
  legacyId: string;
  owner: string;
  amount: string | null;
  data: Record<string, unknown>;
  raw: Record<string, unknown>;
  issues: string[];
  errors: string[];
  linkType?: ModuleKey;
  candidates?: { id: string; code: string; title: string; company: string }[];
  duplicate?: boolean;
};
const maps: Record<string, Record<string, string>> = {
  leads: {
    industry: "D",
    scale: "E",
    address: "F",
    discovery: "G",
    channel: "H",
    city: "I",
    source: "J",
    direction: "K",
    notes: "M",
    enteredOn: "N",
  },
  potential: {
    products: "G",
    contact: "H",
    phone: "I",
    email: "J",
    authority: "L",
    needs: "M",
    timeline: "N",
    nextAction: "Z",
    enteredOn: "AA",
    notes: "AE",
  },
  ideation: {
    products: "D",
    enteredOn: "E",
    needs: "G",
    notes: "H",
    idea: "J",
    solutionBudget: "K",
    deliveryNote: "M",
    deck: "O",
  },
  bd: {
    contact: "C",
    category: "E",
    email: "F",
    phone: "G",
    instagram: "H",
    linkedin: "I",
    nextAction: "J",
    enteredOn: "L",
  },
  documents: {
    notes: "C",
    legacyAttachments: "D",
    documentType: "F",
    requestType: "G",
    requestedOn: "I",
    legacySentOn: "J",
  },
  deals: {
    dealOn: "B",
    industry: "G",
    source: "H",
    region: "I",
    products: "J",
    location: "K",
    duration: "L",
    trees: "M",
    participants: "N",
    plantingOn: "O",
    terms: "R",
    legacyAgreementLink: "T",
    notes: "AA",
  },
  "deal-admin": {
    requiredNotes: "E",
    incomingNotes: "F",
    notes: "G",
    legacyArchiveLink: "P",
  },
  receivables: {
    legacyProjectValue: "D",
    terms: "E",
    installment: "F",
    legacyPaid: "G",
    legacyTax: "H",
    legacyOutstanding: "I",
    notes: "L",
    estimatedPaymentOn: "M",
    nextAction: "N",
  },
};
const specs: Record<
  string,
  {
    company: string;
    fallback?: string;
    id?: string;
    owner?: string;
    amount?: string;
    status?: string;
    link?: ModuleKey;
  }
> = {
  leads: { company: "C", id: "B", owner: "O", status: "L" },
  potential: {
    company: "E",
    id: "B",
    owner: "C",
    amount: "K",
    status: "V",
    link: "leads",
  },
  ideation: {
    company: "B",
    owner: "C",
    amount: "F",
    status: "N",
    link: "leads",
  },
  bd: { company: "D", fallback: "C", owner: "B", status: "K", link: "leads" },
  documents: { company: "B", owner: "E", status: "L", link: "potential" },
  deals: { company: "F", id: "AM", owner: "C", amount: "Q", link: "potential" },
  "deal-admin": { company: "B", amount: "C", link: "deals" },
  receivables: { company: "B", amount: "I", link: "deals" },
};
function value(v: any): unknown {
  if (v == null) return null;
  if (v instanceof Date)
    return Number.isFinite(v.getTime()) ? v.toISOString().slice(0, 10) : null;
  if (typeof v !== "object") return v;
  if ("formula" in v || "sharedFormula" in v) return value(v.result);
  if (v.richText) return v.richText.map((x: any) => x.text).join("");
  if (v.text != null) return v.text;
  if (v.error) return null;
  return null;
}
// Inspect the central directory before inflation. No entries are extracted to disk.
async function zipLimits(bytes: Buffer) {
  await new Promise<void>((resolve, reject) =>
    yauzl.fromBuffer(bytes, { lazyEntries: true }, (err, zip) => {
      if (err || !zip)
        return reject(
          new AppError(
            422,
            "INVALID_XLSX",
            "File bukan workbook XLSX yang valid.",
          ),
        );
      let total = 0,
        count = 0,
        finished = false;
      const fail = () => {
        if (!finished) {
          finished = true;
          zip.close();
          reject(
            new AppError(
              422,
              "XLSX_LIMIT",
              "Workbook terlalu besar, terenkripsi, atau mengandung macro. Gunakan XLSX standar.",
            ),
          );
        }
      };
      zip.on("error", fail);
      zip.on("entry", (e: yauzl.Entry) => {
        total += e.uncompressedSize;
        count++;
        if (
          total > 60 * 1024 * 1024 ||
          count > 4000 ||
          e.generalPurposeBitFlag & 1 ||
          /vbaProject\.bin$/i.test(e.fileName)
        )
          return fail();
        zip.readEntry();
      });
      zip.on("end", () => {
        if (!finished) {
          finished = true;
          resolve();
        }
      });
      zip.readEntry();
    }),
  );
}
async function xmlParts(bytes: Buffer) {
  const parts = new Map<string, string>();
  await new Promise<void>((resolve, reject) =>
    yauzl.fromBuffer(bytes, { lazyEntries: true }, (error, zip) => {
      if (error || !zip) return reject(error);
      zip.on("error", reject);
      zip.on("end", resolve);
      zip.on("entry", (entry: yauzl.Entry) => {
        if (
          !/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(
            entry.fileName,
          )
        ) {
          zip.readEntry();
          return;
        }
        zip.openReadStream(entry, (err, stream) => {
          if (err || !stream) {
            zip.close();
            reject(err);
            return;
          }
          const chunks: Buffer[] = [];
          stream.on("data", (c) => chunks.push(c));
          stream.on("error", reject);
          stream.on("end", () => {
            parts.set(entry.fileName, Buffer.concat(chunks).toString("utf8"));
            zip.readEntry();
          });
        });
      });
      zip.readEntry();
    }),
  );
  return parts;
}
function tags(
  xml: string,
  onTag: (name: string, attrs: Record<string, string>) => void,
) {
  const parser = new SaxesParser();
  parser.on("opentag", (tag) =>
    onTag(tag.name, tag.attributes as Record<string, string>),
  );
  parser.write(xml).close();
}
// ExcelJS drops shared formula result=0 and coerces some text caches with date styles.
// Read literal cached <v> values as well; this never evaluates formulas or external links.
function cachedValues(parts: Map<string, string>, sheetName: string) {
  let relation = "";
  tags(parts.get("xl/workbook.xml") || "", (n, a) => {
    if (n === "sheet" && a.name === sheetName) relation = a["r:id"];
  });
  let target = "";
  tags(parts.get("xl/_rels/workbook.xml.rels") || "", (n, a) => {
    if (n === "Relationship" && a.Id === relation) target = a.Target;
  });
  if (!relation || !target)
    return new Map<string, { type: string; text: string }>();
  const path = target.startsWith("/")
    ? target.slice(1)
    : `xl/${target.replace(/^\.\//, "")}`;
  const result = new Map<string, { type: string; text: string }>();
  const parser = new SaxesParser();
  let address = "",
    type = "",
    text = "",
    inside = false,
    hasValue = false;
  parser.on("opentag", (tag) => {
    if (tag.name === "c") {
      address = String(tag.attributes.r || "");
      type = String(tag.attributes.t || "");
      text = "";
      hasValue = false;
    }
    if (tag.name === "v") {
      inside = true;
      hasValue = true;
    }
  });
  parser.on("text", (t) => {
    if (inside) text += t;
  });
  parser.on("closetag", (tag) => {
    if (tag.name === "v") inside = false;
    if (tag.name === "c" && hasValue) result.set(address, { type, text });
  });
  parser.write(parts.get(path) || "").close();
  return result;
}
export async function parseImport(module: string, bytes: Buffer) {
  const profile = importProfiles[module];
  if (!profile)
    throw new AppError(
      422,
      "FORMAT_UNAVAILABLE",
      "File sumber Outbound / Leads Tracking belum diberikan. Format impor belum ditetapkan.",
    );
  if (!bytes.length || bytes.length > 10 * 1024 * 1024)
    throw new AppError(
      422,
      "FILE_SIZE",
      "Gunakan XLSX berukuran maksimal 10 MB.",
    );
  await zipLimits(bytes);
  let caches: Map<string, { type: string; text: string }>;
  try {
    caches = cachedValues(await xmlParts(bytes), profile.sheet);
  } catch {
    throw new AppError(422, "INVALID_XLSX", "XML workbook tidak valid.");
  }
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(bytes as any);
  } catch {
    throw new AppError(
      422,
      "INVALID_XLSX",
      "Workbook tidak dapat dibaca. Gunakan XLSX standar tanpa password.",
    );
  }
  const sheet = workbook.getWorksheet(profile.sheet);
  if (!sheet)
    throw new AppError(
      422,
      "SHEET_MISMATCH",
      `Worksheet wajib: ${profile.sheet}.`,
    );
  const mismatches = Object.entries(profile.headers)
    .filter(
      ([cell, label]) => norm(value(sheet.getCell(cell).value)) !== norm(label),
    )
    .map(([cell, label]) => `${cell}: ${label}`);
  if (mismatches.length)
    throw new AppError(
      422,
      "HEADER_MISMATCH",
      `Header tidak sesuai: ${mismatches.slice(0, 5).join("; ")}. Jangan geser kolom sumber.`,
    );
  if (sheet.rowCount > 25000 || sheet.columnCount > 120)
    throw new AppError(
      422,
      "XLSX_LIMIT",
      "Batas workbook: 25.000 baris dan 120 kolom.",
    );
  const rows: ImportRow[] = [];
  let skipped = 0;
  const columns = Object.fromEntries(
    Object.entries(profile.headers).map(([cell, label]) => [
      cell.replace(/\d/g, ""),
      label,
    ]),
  );
  for (let n = profile.headerRow + 1; n <= sheet.rowCount; n++) {
    const raw: Record<string, unknown> = {},
      cells: Record<string, unknown> = {},
      formulaColumns: string[] = [];
    let meaningful = false;
    sheet.getRow(n).eachCell((cell) => {
      const col = cell.address.replace(/\d/g, "");
      let v = value(cell.value);
      const cache = caches.get(cell.address);
      if (cell.type === ExcelJS.ValueType.Formula && cache) {
        if (cache.type === "str") v = cache.text;
        else if (
          (cache.type === "" || cache.type === "n") &&
          cache.text !== "" &&
          Number.isFinite(Number(cache.text))
        ) {
          // Keep real dates decoded by ExcelJS, but restore zero and missing numeric caches.
          if (v === null || typeof v === "number") v = Number(cache.text);
        } else if (cache.type === "b") v = cache.text === "1";
      }
      cells[col] = v;
      if (v != null && v !== "")
        raw[col] = { label: columns[col] || col, value: v };
      if (
        typeof cell.value === "object" &&
        cell.value &&
        "hyperlink" in cell.value
      )
        raw[col] = {
          label: columns[col] || col,
          value: v,
          hyperlink: cell.value.hyperlink,
        };
      if (cell.type === ExcelJS.ValueType.Formula) {
        formulaColumns.push(col);
        raw[col] = {
          label: columns[col] || col,
          value: v,
          formula: cell.formula || null,
          formulaCacheMissing: v == null,
        };
      } else if (
        v != null &&
        String(v).trim() !== "" &&
        col !== "A" &&
        typeof v !== "boolean"
      )
        meaningful = true;
    });
    const text = (col?: string) => (col ? String(cells[col] ?? "").trim() : "");
    if (module === "configuration") {
      for (const [col, label] of Object.entries(columns))
        if (text(col))
          rows.push({
            row: n * 100 + sheet.getColumn(col).number,
            title: text(col),
            company: label,
            legacyId: "",
            owner: "",
            amount: null,
            data: { category: label, label: text(col), sourceRow: n },
            raw: { [col]: raw[col] },
            issues: [],
            errors: [],
          });
      continue;
    }
    const spec = specs[module],
      company = text(spec.company) || text(spec.fallback);
    if (!company && !meaningful) {
      skipped++;
      continue;
    }
    const issues: string[] = [],
      errors: string[] = [];
    if (!company)
      errors.push(
        "Identitas perusahaan / pemohon kosong; periksa baris orphan.",
      );
    const data: Record<string, unknown> = {};
    for (const [key, col] of Object.entries(maps[module]))
      if (cells[col] != null) data[key] = cells[col];
    if (data.phone) {
      const normalized = normalizePhone(String(data.phone));
      if (validPhone(normalized)) data.phone = normalized;
      else {
        data.legacyPhone = data.phone;
        data.phone = null;
        issues.push(
          "Nomor lama belum valid internasional; nilai asli disimpan untuk review.",
        );
      }
    }
    const legacyStatus = text(spec.status);
    data.legacyStatus = legacyStatus;
    if (
      legacyStatus &&
      !getModule(module as ModuleKey)?.statuses.includes(legacyStatus)
    )
      issues.push(
        "Status lama disimpan untuk review; status aktif menjadi Legacy Review.",
      );
    if (module === "deal-admin") {
      data.checklist = ["H", "I", "J", "K", "L", "M", "N", "O", "R"].map(
        (col) => ({
          label: columns[col] || col,
          required: false,
          status: cells[col] === true ? "completed" : "pending",
          reason: "",
        }),
      );
      issues.push(
        "Applicability dokumen belum diketahui. Checklist legacy dimulai opsional; tandai item wajib saat review. Centang lama tidak membuktikan file telah tersedia di Drive.",
      );
    }
    if (formulaColumns.length)
      issues.push("Menggunakan cache formula; rumus tidak dijalankan.");
    if (formulaColumns.some((c) => (raw[c] as any)?.formulaCacheMissing))
      issues.push(
        "Sebagian cache formula kosong; nilai asli ditandai dalam provenance.",
      );
    let amount: string | null = null;
    if (spec.amount && text(spec.amount)) {
      const v = cells[spec.amount];
      if (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e16)
        amount = v.toFixed(2);
      else if (/^\d{1,16}(\.\d{1,2})?$/.test(text(spec.amount)))
        amount = text(spec.amount);
      else if (["deals", "receivables"].includes(module))
        errors.push(
          "Nominal tidak valid / format lokal ambigu. Ubah menjadi sel angka Excel.",
        );
      else
        issues.push(
          "Budget lama belum berupa angka pasti; disimpan sebagai catatan, budget numerik tetap kosong.",
        );
    }
    if (["deals", "receivables"].includes(module) && amount === null)
      errors.push("Nilai finansial wajib tersedia; kosong bukan nol.");
    if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(data.email)))
      issues.push("Email lama tidak valid; perbaiki setelah review.");
    rows.push({
      row: n,
      title: company,
      company,
      legacyId: text(spec.id),
      owner: text(spec.owner),
      amount,
      data,
      raw,
      issues,
      errors,
      linkType: spec.link,
    });
  }
  if (!rows.length)
    throw new AppError(
      422,
      "EMPTY_IMPORT",
      "Tidak ada baris bisnis untuk diimpor.",
    );
  if (rows.length > 5000)
    throw new AppError(
      422,
      "ROW_LIMIT",
      "Maksimal 5.000 baris bisnis per file.",
    );
  const names = new Map<string, number>();
  for (const r of rows)
    names.set(norm(r.company), (names.get(norm(r.company)) || 0) + 1);
  for (const r of rows)
    if (module !== "configuration" && (names.get(norm(r.company)) || 0) > 1)
      r.issues.push(
        "Nama berulang dalam file; setiap baris tetap terpisah, tidak di-merge.",
      );
  return {
    module,
    sheet: profile.sheet,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    rows,
    skipped,
    columns,
  };
}
