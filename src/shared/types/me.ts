/** A household member as `GET /api/me` shows it; never carries password data. */
export interface MemberView {
  id: string;
  email: string;
  displayName: string;
  color: string;
  theme: { themeId?: string };
  mustChangePassword: boolean;
}

/** Answer of `GET /api/me` (docs/05). */
export interface MeResponse {
  user: MemberView;
  household: { id: string; name: string; currency: string; timezone: string };
  members: MemberView[];
}
