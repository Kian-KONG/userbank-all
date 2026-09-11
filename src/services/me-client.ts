import { getApiBaseUrl } from '@/constants';
import { fetchWithAuth } from '@/features/auth/fetch-with-auth';
import { createHttpError } from '@/lib/errors';
import type { MeResponse } from '@/types/org';

export interface OrgMember {
  id: string;
  username?: string | null;
  primaryEmail?: string | null;
  name?: string | null;
}

export const meClient = {
  async getMe(): Promise<MeResponse> {
    const res = await fetchWithAuth(`${getApiBaseUrl()}/me`);
    if (!res.ok) {
      throw await createHttpError(res, 'Failed to load organization settings.');
    }
    return res.json();
  },

  async listOrganizations(): Promise<Array<{ id: string; name: string | null }>> {
    const res = await fetchWithAuth(`${getApiBaseUrl()}/me/organizations`);
    if (!res.ok) {
      throw await createHttpError(res, 'Failed to load organizations.');
    }
    const body = await res.json() as { organizations?: Array<{ id: string; name: string | null }> };
    return Array.isArray(body.organizations) ? body.organizations : [];
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    const res = await fetchWithAuth(`${getApiBaseUrl()}/me/password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    if (!res.ok) {
      throw await createHttpError(res, 'Failed to update password.');
    }
  },

  async listOrgUsers(): Promise<OrgMember[]> {
    const res = await fetchWithAuth(`${getApiBaseUrl()}/org/users`);
    if (!res.ok) {
      throw await createHttpError(res, 'Failed to load organization members.');
    }
    const body = await res.json() as { users?: OrgMember[] };
    return Array.isArray(body.users) ? body.users : [];
  },

  async resetOrgUserPassword(userId: string, newPassword: string): Promise<void> {
    const res = await fetchWithAuth(`${getApiBaseUrl()}/org/users/${encodeURIComponent(userId)}/password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newPassword }),
    });
    if (!res.ok) {
      throw await createHttpError(res, 'Failed to reset password.');
    }
  },
};
