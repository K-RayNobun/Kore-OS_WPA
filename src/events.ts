// ── Application events ───────────────────────────────────────────────────────
// Tiny channel between the API client and the store, so neither has to import the other.

const UNAUTH_EVENT = 'kore:unauthorized';

export function emitUnauthorized() {
  window.dispatchEvent(new Event(UNAUTH_EVENT));
}

export function onUnauthorized(handler: () => void): () => void {
  window.addEventListener(UNAUTH_EVENT, handler);
  return () => window.removeEventListener(UNAUTH_EVENT, handler);
}
