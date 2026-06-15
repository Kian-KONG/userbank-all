import { fetchWithAuth } from '@/features/auth/fetch-with-auth';
import { getApiBaseUrl } from '@/constants';
import { createHttpError } from '@/lib/errors';
import type { MeResponse } from '@/types/org';

export const meClient = {
  async getMe(): Promise<MeResponse> {
    const res = await fetchWithAuth(`${getApiBaseUrl()}/me`);
    if (!res.ok) {
      throw await createHttpError(res, 'Failed to load organization settings.');
    }
    return res.json();
  },
};
