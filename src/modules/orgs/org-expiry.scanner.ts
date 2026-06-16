/**
 * Background scanner that promotes trial orgs whose `trial_ends_at` has
 * passed to `expired`. The runtime resolver (`resolveOrgStatus`) computes
 * the same status on the fly, so this is a periodic write-back to keep the
 * DB in sync with reality.
 *
 * Uses a simple `setInterval` (not BullMQ) because the work is idempotent,
 * singleton, and cheap — no need for a durable job queue.
 */

import { markExpiredTrials } from '../../plugins/org-repository.js';
import { env } from '../../config/env.js';

const DEFAULT_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24h

export interface ExpiryScannerHandle {
  stop(): void;
}

export interface ExpiryScannerLogger {
  info: (msg: string) => void;
  warn: (msg: string, extra?: unknown) => void;
  error: (msg: string, extra?: unknown) => void;
}

export interface ExpiryScannerOptions {
  intervalMs?: number;
  logger?: ExpiryScannerLogger;
  /** Override for tests: returns the current time. */
  now?: () => Date;
  /** Override the scan function (e.g. for tests). */
  scan?: (now: Date) => Promise<number>;
}

export function startOrgExpiryScanner(
  options: ExpiryScannerOptions = {},
): ExpiryScannerHandle {
  const rawInterval = options.intervalMs ?? env.ORG_EXPIRY_SCAN_INTERVAL_MS ?? DEFAULT_INTERVAL_MS;
  const intervalMs = Number(rawInterval);
  const scan = options.scan ?? markExpiredTrials;

  if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
    options.logger?.info(
      `[org-expiry] scanner disabled (intervalMs=${rawInterval})`,
    );
    return { stop: () => {} };
  }

  const log = options.logger ?? (console as unknown as ExpiryScannerLogger);
  const getNow = options.now ?? (() => new Date());
  let stopped = false;
  let running = false;

  async function tick(): Promise<void> {
    if (stopped || running) return;
    running = true;
    try {
      const updated = await scan(getNow());
      if (updated > 0) {
        log.info(`[org-expiry] marked ${updated} trial org(s) as expired`);
      } else {
        log.info(`[org-expiry] no expired trials`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      log.error(`[org-expiry] scan failed: ${message}`, err);
    } finally {
      running = false;
    }
  }

  // Run once on startup so an instance that boots after a long downtime
  // immediately catches up. Then schedule periodic scans.
  void tick();
  const timer = setInterval(() => { void tick(); }, intervalMs);
  // Don't keep the event loop alive solely for the scan
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  log.info(`[org-expiry] scanner started (interval=${intervalMs}ms)`);

  return {
    stop: () => {
      stopped = true;
      clearInterval(timer);
    },
  };
}
