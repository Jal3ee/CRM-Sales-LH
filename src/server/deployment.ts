export function deploymentOrigin(values: NodeJS.ProcessEnv): string {
  return (
    values.APP_ORIGIN || values.RENDER_EXTERNAL_URL || "http://127.0.0.1:5173"
  );
}

/** Pure validation: return field names and safe messages, never environment values. */
export function productionConfigErrors(values: NodeJS.ProcessEnv): string[] {
  const errors: string[] = [];
  if (values.NODE_ENV !== "production")
    errors.push("NODE_ENV must be production.");
  const origin = deploymentOrigin(values);
  try {
    const url = new URL(origin);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== "/" ||
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    )
      errors.push("APP_ORIGIN must be a public HTTPS origin without a path.");
  } catch {
    errors.push("APP_ORIGIN must be a public HTTPS origin.");
  }
  if (values.DATABASE_ALLOW_INSECURE_DEV === "true")
    errors.push("DATABASE_ALLOW_INSECURE_DEV is forbidden in production.");
  try {
    const url = new URL(values.DATABASE_URL || "");
    if (
      !["postgres:", "postgresql:"].includes(url.protocol) ||
      !url.hostname ||
      !url.username ||
      !url.password ||
      url.pathname.length < 2
    )
      errors.push(
        "DATABASE_URL must contain PostgreSQL credentials and a database name.",
      );
    if (
      ["disable", "allow", "prefer", "no-verify"].includes(
        url.searchParams.get("sslmode") || "",
      )
    )
      errors.push("DATABASE_URL must not request unverified or optional TLS.");
  } catch {
    errors.push("DATABASE_URL is missing or invalid.");
  }
  for (const key of ["APP_ENCRYPTION_KEY", "BACKUP_ENCRYPTION_KEY"])
    if (
      !/^[a-f\d]{64}$/i.test(values[key] || "") ||
      /^(.)\1{63}$/.test(values[key] || "")
    )
      errors.push(
        `${key} must be an existing, securely generated 64-character hex key.`,
      );
  for (const key of [
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET",
    "GOOGLE_DRIVE_FOLDER_ID",
  ])
    if (!values[key]?.trim()) errors.push(`${key} is required.`);
  for (const [key, path] of [
    ["GOOGLE_REDIRECT_URI", "/api/v1/drive/callback"],
    ["GOOGLE_CALENDAR_REDIRECT_URI", "/api/v1/calendar/callback"],
  ]) {
    if (!values[key]) continue;
    try {
      const callback = new URL(values[key]!);
      if (
        callback.origin !== new URL(origin).origin ||
        callback.pathname !== path ||
        callback.search ||
        callback.hash
      )
        errors.push(
          `${key} must match the production origin and callback path.`,
        );
    } catch {
      errors.push(`${key} is invalid.`);
    }
  }
  if (values.CRM_DB_SCHEMA && values.CRM_DB_SCHEMA !== "crm_lh")
    errors.push("Production must use the crm_lh schema.");
  return errors;
}
