import type { Role } from "../shared/permissions";
export type AuthUser = {
  id: string;
  username: string;
  name: string;
  email: string | null;
  role: Role;
  active: boolean;
  mfaEnabled: boolean;
  elevated: boolean;
  accountType?: "permanent" | "intern";
  mentorId?: string | null;
  accessExpiresAt?: string | null;
};
export type Session = {
  id: string;
  csrf_token: string;
  portal: string;
  mfa_verified_at: string | null;
  elevated_at: string | null;
};
export type AppEnv = {
  Variables: { user: AuthUser; session: Session; requestId: string };
};
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
