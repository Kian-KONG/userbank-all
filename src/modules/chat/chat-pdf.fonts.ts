import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Font } from '@react-pdf/renderer';

const FONT_DIR = path.join(
  fileURLToPath(new URL('../../../assets/pdf/fonts', import.meta.url)),
);
const CHINESE_FONT_FAMILY = 'Noto Sans SC';
const FALLBACK_FONT_FAMILY = 'Helvetica';

interface FontVariant {
  weight: number;
  localFilename: string;
}

const VARIANTS: FontVariant[] = [
  {
    weight: 400,
    localFilename: 'NotoSansSC-Regular.ttf',
  },
  {
    weight: 700,
    localFilename: 'NotoSansSC-Bold.ttf',
  },
];

function hasLocalFonts(): boolean {
  return VARIANTS.every((variant) => existsSync(path.join(FONT_DIR, variant.localFilename)));
}

let chineseFontRegistered = false;

export function getPdfFontFamily(): string {
  return chineseFontRegistered ? CHINESE_FONT_FAMILY : FALLBACK_FONT_FAMILY;
}

export function ensureChineseFont(): void {
  if (chineseFontRegistered) return;

  if (!hasLocalFonts()) {
    console.warn(
      `[chat-pdf] Local Noto Sans SC fonts not found in ${FONT_DIR}. ` +
      `PDF exports will use ${FALLBACK_FONT_FAMILY} (no CJK support).`,
    );
    return;
  }

  try {
    Font.register({
      family: CHINESE_FONT_FAMILY,
      fonts: VARIANTS.map((variant) => ({
        src: path.join(FONT_DIR, variant.localFilename),
        fontWeight: variant.weight,
      })),
    });

    Font.registerHyphenationCallback((word) => [word]);
    chineseFontRegistered = true;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(
      `[chat-pdf] Failed to register Chinese font (${message}). ` +
      `PDF exports will use ${FALLBACK_FONT_FAMILY} (no CJK support).`,
    );
  }
}
