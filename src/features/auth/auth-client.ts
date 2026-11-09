import { createAuthClient } from 'better-auth/react';
import { organizationClient } from 'better-auth/client/plugins';
import { getApiBaseUrl } from '@/constants';

export const authClient = createAuthClient({
  baseURL: `${getApiBaseUrl()}/auth`,
  plugins: [organizationClient()],
});
