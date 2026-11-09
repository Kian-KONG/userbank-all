export const configuredOrganizationId = (
  import.meta.env.VITE_AUTH_ORGANIZATION_ID?.trim()
  || import.meta.env.VITE_LOGTO_ORGANIZATION_ID?.trim()
  || ''
);

export const organizationBinding: 'env' | 'token' = configuredOrganizationId ? 'env' : 'token';
