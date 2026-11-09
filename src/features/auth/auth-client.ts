import { createAuthClient } from 'better-auth/react';
import { organizationClient } from 'better-auth/client/plugins';
import { resolveAuthBaseUrl } from '@/features/auth/auth-base-url';

export { resolveAuthBaseUrl };

export const authClient = createAuthClient({
  baseURL: resolveAuthBaseUrl(),
  plugins: [organizationClient()],
});
