// Node module-resolution hooks so `node --test` can import the app's TS sources
// directly (Node strip-types): maps the `@/` alias to src/ and appends `.ts`
// to extensionless relative imports, mirroring the Vite/bundler resolution.
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

// Vite injects import.meta.env; provide a minimal stand-in under plain Node.
globalThis.__opencodeTestImportMetaEnv ??= {};

const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('@/')) {
    const base = path.join(srcDir, specifier.slice(2));
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
      try {
        if (existsSync(candidate)) {
          return await nextResolve(pathToFileURL(candidate).href, context);
        }
      } catch {
        // fall through to the next candidate
      }
    }
  }
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    const isRelative = specifier.startsWith('./') || specifier.startsWith('../');
    if (isRelative && context.parentURL?.startsWith('file:') && error?.code === 'ERR_MODULE_NOT_FOUND') {
      const base = fileURLToPath(new URL(specifier, context.parentURL));
      for (const suffix of ['.ts', '.tsx', '/index.ts']) {
        const candidate = `${base}${suffix}`;
        if (existsSync(candidate)) {
          return nextResolve(pathToFileURL(candidate).href, context);
        }
      }
    }
    throw error;
  }
}

export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context);
  if (
    result.format === 'module-typescript'
    && result.source != null
  ) {
    const text = typeof result.source === 'string'
      ? result.source
      : Buffer.from(result.source).toString('utf8');
    if (text.includes('import.meta.env')) {
      return {
        ...result,
        source: text.replaceAll(
          'import.meta.env',
          '(globalThis.__opencodeTestImportMetaEnv ?? {})',
        ),
      };
    }
  }
  return result;
}