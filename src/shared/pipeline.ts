export const TERMINAL_STAGES = ["Deal", "Lost Deal", "Rejected"] as const;
export const TEMPERATURES = ["Cold", "Warm", "Hot"] as const;
export const BANT_FIELDS = [
  "budget",
  "authority",
  "needs",
  "timeline",
] as const;
export function stageTemperature(stage: string, current = "Cold") {
  return current;
}
export function missingBant(record: {
  amount?: string | null;
  data: Record<string, unknown>;
}) {
  const missing: string[] = [];
  if (
    !record.amount ||
    !/^\d+(\.\d{1,2})?$/.test(record.amount) ||
    Number(record.amount) <= 0
  )
    missing.push("Budget");
  for (const [key, label] of [
    ["authority", "Authority"],
    ["needs", "Needs"],
    ["timeline", "Timeline"],
  ] as const) {
    const raw = record.data[key];
    if (Array.isArray(raw)) {
      if (raw.filter((x) => String(x || "").trim()).length === 0)
        missing.push(label);
    } else if (
      !String(raw || "").trim() ||
      /^(?:-|n\/?a|unknown|belum)$/i.test(String(raw).trim())
    ) {
      missing.push(label);
    }
  }
  return missing;
}
