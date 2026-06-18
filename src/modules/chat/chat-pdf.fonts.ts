import { existsSync } from 'node:fs';
import path from 'node:path';
import { Font } from '@react-pdf/renderer';

const FONT_DIR = path.join(process.cwd(), 'assets/pdf/fonts');
const CDN_BASE = 'https://fonts.gstatic.com/s/notosanssc/v36/';

interface FontVariant {
  weight: number;
  localFilename: string;
  cdnFilename: string;
}

const VARIANTS: FontVariant[] = [
  {
    weight: 400,
    localFilename: 'NotoSansSC-Regular.ttf',
    cdnFilename: 'k3kCo84MPvpLmixcA63oeAL7Iqp5IZJF9bmaG9_EnYxNbPzS5HE.ttf',
  },
  {
    weight: 700,
    localFilename: 'NotoSansSC-Bold.ttf',
    cdnFilename: 'k3kCo84MPvpLmixcA63oeAL7Iqp5IZJF9bmaG9_FnYxNbPzS5HE.ttf',
  },
];

function resolveFontSrc(filename: string): string {
  const localPath = path.join(FONT_DIR, filename);
  if (existsSync(localPath)) return localPath;
  return `${CDN_BASE}${filename}`;
}

let registered = false;

export function ensureChineseFont(): void {
  if (registered) return;

  try {
    Font.register({
      family: 'Noto Sans SC',
      fonts: VARIANTS.map((variant) => ({
        src: resolveFontSrc(variant.localFilename),
        fontWeight: variant.weight,
      })),
    });

    Font.registerHyphenationCallback((word) => [word]);
    registered = true;
  } catch {
    console.warn(
      '[chat-pdf] Failed to register Chinese font. PDF exports will use Helvetica (no CJK support). ' +
      `Place Noto Sans SC .ttf files in ${FONT_DIR} or ensure the CDN is reachable: ${CDN_BASE}`,
    );
  }
}
