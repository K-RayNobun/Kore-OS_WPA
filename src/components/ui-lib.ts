// ── Shared non-component helpers ────────────────────────────────────────────
// ui.tsx only exports React components (react-refresh/only-export-components);
// the class-join helper and the status maps live here instead.

import type { MissionStatus } from '../types';

export type Tone = 'neutral' | 'emerald' | 'amber' | 'red' | 'cyan' | 'indigo' | 'zinc';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

export const STATUS_TONE: Record<MissionStatus, Tone> = {
  RUNNING: 'emerald',
  QUEUED: 'zinc',
  PAUSED: 'amber',
  AWAITING_HUMAN: 'red',
  INTERRUPTED: 'amber',
  COMPLETED: 'cyan',
  FAILED: 'red',
  CHECKPOINTING: 'indigo',
};

export const STATUS_LABEL: Record<MissionStatus, string> = {
  RUNNING: 'Running',
  QUEUED: 'Queued',
  PAUSED: 'Paused',
  AWAITING_HUMAN: 'Awaiting',
  INTERRUPTED: 'Interrupted',
  COMPLETED: 'Completed',
  FAILED: 'Failed',
  CHECKPOINTING: 'Checkpointing',
};

