import { existsSync } from 'node:fs';
import path from 'node:path';

function resolvePdfAssetPath(filename: string): string {
  const candidate = path.join(process.cwd(), 'assets/pdf', filename);
  if (existsSync(candidate)) return candidate;
  return candidate;
}

export const PDF_LOGO_SRC = resolvePdfAssetPath('favicon.svg');
export const PDF_UX_MARK_SRC = resolvePdfAssetPath('UX.svg');
