import path from 'node:path';
import { fileURLToPath } from 'node:url';

function resolvePdfAssetPath(filename: string): string {
  return path.join(
    fileURLToPath(new URL('../../../assets/pdf', import.meta.url)),
    filename,
  );
}

export const PDF_LOGO_SRC = resolvePdfAssetPath('favicon.svg');
export const PDF_UX_MARK_SRC = resolvePdfAssetPath('UX.svg');
