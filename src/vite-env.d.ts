/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_DEV_AUTH_ENABLED?: string;
  readonly VITE_DEV_AUTH_DEFAULT_ORG_ID?: string;
  readonly VITE_DEV_AUTH_DEFAULT_EMAIL?: string;
  readonly VITE_DEV_AUTH_DEFAULT_SUB?: string;
  readonly VITE_LOGTO_APP_ID?: string;
  readonly VITE_LOGTO_ENDPOINT?: string;
  readonly VITE_LOGTO_ORGANIZATION_ID?: string;
  readonly VITE_LOGTO_POST_LOGOUT_REDIRECT?: string;
  readonly VITE_LOGTO_REDIRECT?: string;
  readonly VITE_LOGTO_RESOURCE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module 'pptx-browser' {
  export default class PptxRenderer {
    slideCount: number;
    load(source: File | Blob | ArrayBuffer | Uint8Array): Promise<void>;
    renderSlide(slideIndex: number, canvas: HTMLCanvasElement, width?: number): Promise<void>;
    destroy(): void;
  }
}
