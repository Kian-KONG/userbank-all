import { env } from '../../../config/env.js';
import { pool } from '../../../plugins/db.js';
import type { NewsProvider } from './news.types.js';

export async function reserveProviderUsage(provider: NewsProvider | string): Promise<boolean> {
  const now = new Date().toISOString();
  const month = currentMonth();
  const softLimit = Math.min(env.NEWS_PROVIDER_SOFT_LIMIT, env.NEWS_MONTHLY_PROVIDER_LIMIT);

  const result = await pool.query<{ count: number }>(
    `INSERT INTO api_usage_monthly (provider, month, count, updated_at)
     VALUES ($1, $2, 1, $3)
     ON CONFLICT (provider, month) DO UPDATE
       SET count = api_usage_monthly.count + 1,
           updated_at = $3
       WHERE api_usage_monthly.count < $4
     RETURNING count`,
    [provider, month, now, softLimit],
  );

  return (result.rowCount ?? 0) > 0;
}

export async function releaseProviderUsage(provider: NewsProvider | string): Promise<void> {
  const month = currentMonth();
  const now = new Date().toISOString();

  await pool.query(
    `UPDATE api_usage_monthly
     SET count = GREATEST(count - 1, 0),
         updated_at = $3
     WHERE provider = $1 AND month = $2`,
    [provider, month, now],
  );
}

function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}
