export const ROLES = [
  "QL",
  "CL",
  "BD",
  "Lead",
  "Admin",
  "Analyst",
  "Manager",
  "Viewer",
] as const;
export type Role = (typeof ROLES)[number];
export const ADMIN_ROLES: readonly Role[] = ["Lead", "Analyst", "Manager"];
export const FINANCE_ROLES: readonly Role[] = [
  "Lead",
  "Admin",
  "Analyst",
  "Manager",
  "Viewer",
];
export type ModuleKey =
  | "leads"
  | "outbound"
  | "potential"
  | "tracking"
  | "ideation"
  | "bd"
  | "documents"
  | "deals"
  | "deal-admin"
  | "receivables";
export function canAdmin(role: Role): boolean {
  return ADMIN_ROLES.includes(role);
}
export function canFinance(role: Role): boolean {
  return FINANCE_ROLES.includes(role);
}
export function canAccessModule(role: Role, module: ModuleKey): boolean {
  return !["deal-admin", "receivables"].includes(module) || canFinance(role);
}
export function canWriteModule(role: Role, module: ModuleKey): boolean {
  return (
    canAccessModule(role, module) && !["Analyst", "Viewer"].includes(role)
  );
}
export function canManageUsers(role: Role): boolean {
  return canAdmin(role);
}
export function isRole(value: unknown): value is Role {
  return ROLES.includes(value as Role);
}
