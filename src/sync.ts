// ── Sync health (no store coupling) ──────────────────────────────────────────
// Tracks the last successful fetch time per endpoint so panels can show an
// actionable "endpoint unavailable" state, and exposes a manual refresh hook
// (driven by App's polling loop) so a "Retry now" button can force a re-poll
// without dragging the global store into the API client.

const lastOk: Record<string, number> = {};
let refreshHandler: (() => void) | null = null;

export function recordOk(key: string): void {
  lastOk[key] = Date.now();
}

export function getOk(key: string): number | undefined {
  return lastOk[key];
}

export function setRefreshHandler(fn: () => void): void {
  refreshHandler = fn;
}

export function requestRefresh(): void {
  refreshHandler?.();
}
