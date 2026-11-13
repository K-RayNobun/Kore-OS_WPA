// ── Shared UI primitives ────────────────────────────────────────────────────
// A small, consistent design system for the Kore OS Control Center: surfaces,
// pills, stats, modal/sheet, and status badges. Keeps spacing, radii, and the
// accent palette coherent across every screen.

import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { MissionStatus } from '../types';
import { Boxes } from 'lucide-react';

export type Tone = 'neutral' | 'emerald' | 'amber' | 'red' | 'cyan' | 'indigo' | 'zinc';

export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <div
      className="shrink-0 rounded-lg bg-gradient-to-br from-emerald-500 to-cyan-600 flex items-center justify-center shadow-[0_0_0_1px_rgba(255,255,255,0.06)]"
      style={{ width: size, height: size }}
    >
      <Boxes size={size * 0.6} className="text-black/90" />
    </div>
  );
}

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

const TONE: Record<Tone, string> = {
  neutral: 'bg-zinc-800 text-zinc-300 border-zinc-700',
  emerald: 'bg-emerald-950 text-emerald-400 border-emerald-800',
  amber: 'bg-amber-950 text-amber-400 border-amber-800',
  red: 'bg-red-950 text-red-400 border-red-800',
  cyan: 'bg-cyan-950 text-cyan-400 border-cyan-800',
  indigo: 'bg-indigo-950 text-indigo-300 border-indigo-800',
  zinc: 'bg-zinc-900 text-zinc-500 border-zinc-800',
};

export function Surface({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('bg-zinc-900/40 border border-zinc-800 rounded-xl', className)}>{children}</div>;
}

export function SectionTitle({
  icon: Icon, children, action, hint,
}: { icon?: LucideIcon; children: ReactNode; action?: ReactNode; hint?: string }) {
  return (
    <div className="flex items-center justify-between gap-2 mb-2">
      <div className="flex items-center gap-1.5 min-w-0">
        {Icon && <Icon size={13} className="text-zinc-500 shrink-0" />}
        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 truncate">{children}</span>
        {hint && <span className="text-[9px] text-zinc-600 font-mono truncate">{hint}</span>}
      </div>
      {action}
    </div>
  );
}

export function Stat({
  label, value, tone = 'emerald', sub,
}: { label: string; value: ReactNode; tone?: Tone; sub?: ReactNode }) {
  return (
    <Surface className="p-2.5">
      <div className="text-[9px] text-zinc-500 uppercase tracking-wide">{label}</div>
      <div className={cx('text-sm font-mono mt-0.5', TONE[tone].split(' ')[1])}>{value}</div>
      {sub && <div className="text-[8px] text-zinc-600 font-mono mt-0.5">{sub}</div>}
    </Surface>
  );
}

export function Pill({
  children, tone = 'zinc', className,
}: { children: ReactNode; tone?: Tone; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[9px] font-semibold', TONE[tone], className)}>
      {children}
    </span>
  );
}

export function IconButton({
  icon: Icon, label, onClick, tone = 'zinc', className, disabled,
}: { icon: LucideIcon; label?: string; onClick?: () => void; tone?: Tone; className?: string; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={cx(
        'inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wide transition select-none',
        TONE[tone],
        disabled && 'opacity-40 pointer-events-none',
        className,
      )}
    >
      <Icon size={13} />
      {label && <span>{label}</span>}
    </button>
  );
}

export function EmptyState({ icon: Icon, title, hint }: { icon?: LucideIcon; title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-6">
      {Icon && <Icon size={26} className="text-zinc-700 mb-2" />}
      <div className="text-[11px] text-zinc-500">{title}</div>
      {hint && <div className="text-[9px] text-zinc-600 mt-1 max-w-[16rem]">{hint}</div>}
    </div>
  );
}

export function Modal({
  open, onClose, title, children, maxWidth = 'max-w-lg', hideClose,
}: { open: boolean; onClose: () => void; title?: string; children: ReactNode; maxWidth?: string; hideClose?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-end md:justify-center md:items-center bg-black/70 md:p-4" onClick={onClose}>
      <div
        className={cx('w-full bg-zinc-950 border border-zinc-800 rounded-t-2xl md:rounded-xl flex flex-col max-h-[90vh] overflow-hidden', maxWidth)}
        onClick={(e) => e.stopPropagation()}
      >
        {title && (
          <div className="flex items-center justify-between p-3 border-b border-zinc-900 shrink-0">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-300">{title}</span>
            {!hideClose && (
              <button onClick={onClose} className="text-zinc-500 hover:text-white" aria-label="Close">
                <X size={16} />
              </button>
            )}
          </div>
        )}
        <div className="overflow-y-auto min-h-0">{children}</div>
      </div>
    </div>
  );
}

// ── Status badges ──────────────────────────────────────────────────────────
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

export function StatusBadge({ status, className }: { status: MissionStatus; className?: string }) {
  return <Pill tone={STATUS_TONE[status] ?? 'zinc'} className={className}>{STATUS_LABEL[status] ?? status}</Pill>;
}

// ── Séparateur de lane FLUX A / FLUX B ───────────────────────────────────────
export function Separator({ orientation = 'vertical', label }: { orientation?: 'vertical' | 'horizontal'; label?: string }) {
  return (
    <div
      className={cx(
        'relative flex items-center',
        orientation === 'vertical' ? 'h-full w-px bg-zinc-800 mx-2' : 'w-full h-px bg-zinc-800 my-2',
      )}
    >
      {label && (
        <span className="absolute top-1/2 -translate-y-1/2 bg-zinc-950 px-1.5 text-[8px] font-bold text-zinc-500">
          {label}
        </span>
      )}
    </div>
  );
}
