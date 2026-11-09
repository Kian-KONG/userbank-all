/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_AUTH_ORGANIZATION_ID?: string;
  readonly VITE_DEV_AUTH_ENABLED?: string;
  readonly VITE_DEV_AUTH_DEFAULT_ORG_ID?: string;
  readonly VITE_DEV_AUTH_DEFAULT_EMAIL?: string;
  readonly VITE_DEV_AUTH_DEFAULT_PASSWORD?: string;
  readonly VITE_DEV_AUTH_DEFAULT_SUB?: string;
  readonly VITE_LOGTO_ORGANIZATION_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
