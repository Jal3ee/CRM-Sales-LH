export const CONTACT_STATUSES = [
  "Not contacted yet",
  "Contacted",
  "Connected",
  "No response",
  "Response",
];
export const OUTBOUND_STAGES = ["Awareness", "Interest", "Cold"];
export const FUNNELS = ["Prospect", "Decision"];
export const HANDOVER_STATUSES = ["Belum", "Partial", "Full"];
export const MEETING_TYPES = [
  "Initial Meeting",
  "Negotiation Meeting",
  "Follow-up",
  "Closing",
];
export const CITIES = [
  "Ambon",
  "Balikpapan",
  "Banda Aceh",
  "Bandar Lampung",
  "Bandung",
  "Banjarbaru",
  "Banjarmasin",
  "Batam",
  "Bekasi",
  "Bengkulu",
  "Bogor",
  "Cilegon",
  "Cimahi",
  "Cirebon",
  "Denpasar",
  "Depok",
  "Gorontalo",
  "Jakarta Barat",
  "Jakarta Pusat",
  "Jakarta Selatan",
  "Jakarta Timur",
  "Jakarta Utara",
  "Jambi",
  "Jayapura",
  "Kendari",
  "Kupang",
  "Magelang",
  "Makassar",
  "Malang",
  "Mamuju",
  "Manado",
  "Manokwari",
  "Mataram",
  "Medan",
  "Merauke",
  "Nabire",
  "Padang",
  "Palangka Raya",
  "Palembang",
  "Palu",
  "Pangkalpinang",
  "Pekanbaru",
  "Pontianak",
  "Samarinda",
  "Semarang",
  "Serang",
  "Sorong",
  "Surabaya",
  "Surakarta",
  "Tangerang",
  "Tangerang Selatan",
  "Tanjung Selor",
  "Tanjungpinang",
  "Ternate",
  "Tidore Kepulauan",
  "Wamena",
  "Yogyakarta",
];
export function normalizePhone(value: string) {
  let v = value.trim().replace(/[\s().-]/g, "");
  if (v.startsWith("0")) v = "+62" + v.slice(1);
  else if (v.startsWith("62")) v = "+" + v;
  else if (/^[1-9]\d{6,13}$/.test(v)) v = "+62" + v;
  return v;
}
export function formatIndonesianPhone(value: string) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  let digits = raw.replace(/\D/g, "");
  if (digits.startsWith("62")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = digits.slice(1);
  digits = digits.slice(0, 13);
  if (!digits) return "";
  const p1 = digits.slice(0, 3),
    p2 = digits.slice(3, 7),
    p3 = digits.slice(7, 13);
  return [p1, p2, p3].filter(Boolean).join("-");
}
export const validPhone = (v: string) => /^\+[1-9]\d{7,14}$/.test(v);
export function sourceDirection(source: string, mappings: string[]) {
  return Object.fromEntries(
    mappings.map((s) => {
      const at = s.lastIndexOf("|");
      return [s.slice(0, at).trim(), s.slice(at + 1).trim()];
    }),
  )[source];
}
export function isoWeek(date: string) {
  const d = new Date(date.slice(0, 10) + "T00:00:00Z");
  if (!Number.isFinite(d.getTime())) return "—";
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const year = d.getUTCFullYear();
  return `${year}-W${String(Math.ceil(((d.getTime() - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7)).padStart(2, "0")}`;
}
