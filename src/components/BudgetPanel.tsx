import { useState } from 'react';
import { Droplet, Plus } from 'lucide-react';
import type { ApiCtx } from '../api';
import { toggleCeiling, refillBudget } from '../api';
import { useStore } from '../store';
import { DEFAULT_POLICY } from '../policy';
import { formatTokens } from '../format';
import { Surface, SectionTitle, Stat, EmptyState } from './ui';
import { cx } from './ui-lib';

function projectExhaustion(remaining: number, burnPerMin?: number): string {
  if (remaining <= 0) return 'exhausted';
  if (!burnPerMin || burnPerMin <= 0) return 'no burn';
  const mins = remaining / burnPerMin;
  if (mins >= 1440) return `~${(mins / 1440).toFixed(1)}d left`;
  if (mins >= 60) return `~${(mins / 60).toFixed(1)}h left`;
  return `~${Math.round(mins)}m left`;
}

export function BudgetPanel({ ctx }: { ctx: ApiCtx }) {
  const budget = useStore((s) => s.budget);
  const missions = useStore((s) => s.missions);
  const [refill, setRefill] = useState('50000');

  if (!budget) {
    return (
      <div className="p-3 space-y-3">
        <SectionTitle icon={Droplet}>Budget Pool</SectionTitle>
        <LegacyCeiling ctx={ctx} on={false} />
        <EmptyState title="Budget pool not reported by gateway yet." hint="It will appear here once the backend publishes /api/v1/budget." />
      </div>
    );
  }

  const reserve = Math.round(budget.totalTokens * DEFAULT_POLICY.reservePct);
  const spendable = Math.max(0, budget.totalTokens - reserve);
  const remaining = Math.max(0, spendable - budget.consumedTokens);
  const totalPct = budget.totalTokens > 0 ? Math.round((budget.consumedTokens / budget.totalTokens) * 100) : 0;
  const alloc = budget.allocations || [];

  return (
    <div className="p-3 space-y-3">
      <SectionTitle icon={Droplet}>Budget Pool</SectionTitle>

      <Surface className="p-3">
        <div className="flex justify-between text-[10px] text-zinc-400 mb-1.5">
          <span>Token pool</span>
          <span className="font-mono">
            <span className="text-amber-400">{formatTokens(budget.consumedTokens)}</span>
            <span className="text-zinc-600"> / </span>
            <span className="text-zinc-200">{formatTokens(budget.totalTokens)}</span> tk
          </span>
        </div>
        <div className="w-full bg-zinc-800 h-2.5 rounded-full overflow-hidden flex">
          <div className="bg-amber-500 h-full transition-all" style={{ width: `${totalPct}%` }} />
          <div className="bg-zinc-700 h-full border-l border-black/40" style={{ width: `${budget.totalTokens > 0 ? (reserve / budget.totalTokens) * 100 : 0}%` }} />
        </div>
        <div className="flex justify-between text-[8px] font-mono text-zinc-600 mt-1">
          <span>consumed {totalPct}%</span>
          <span className="text-zinc-500">fenced reserve {formatTokens(reserve)} tk</span>
        </div>
      </Surface>

      <div className="grid grid-cols-2 gap-2">
        <Stat label="Spendable left" value={`${formatTokens(remaining)} tk`} tone="emerald" />
        <Stat label="Projection" value={projectExhaustion(remaining, budget.burnRatePerMin)} tone="cyan" />
      </div>

      <Surface className="p-3 space-y-2">
        <SectionTitle>Refill pool</SectionTitle>
        <div className="flex gap-2">
          <input
            type="number"
            value={refill}
            onChange={(e) => setRefill(e.target.value)}
            className="flex-1 bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-zinc-700"
          />
          <button
            onClick={() => refillBudget(ctx, Number(refill) || 0).catch(() => {})}
            className="flex items-center gap-1 px-3 bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg text-[10px] font-bold uppercase"
          >
            <Plus size={12} /> Refill
          </button>
        </div>
      </Surface>

      <LegacyCeiling ctx={ctx} on={budget.ceilActive ?? false} />

      {alloc.length > 0 && (
        <Surface className="p-3 space-y-2">
          <SectionTitle hint={`${alloc.length}`}>Allocations</SectionTitle>
          <div className="space-y-1.5">
            {alloc.slice(0, 12).map((a) => {
              const pct = a.allocated > 0 ? Math.min(100, Math.round((a.consumed / a.allocated) * 100)) : 0;
              const m = missions[a.missionId];
              return (
                <div key={a.missionId} className="flex items-center gap-2">
                  <span className="text-[9px] text-zinc-500 font-mono w-24 truncate">{m?.prompt || a.missionId}</span>
                  <div className="flex-1 bg-zinc-800 h-1 rounded-full overflow-hidden">
                    <div className={cx('h-full transition-all', pct > 90 ? 'bg-red-500' : 'bg-amber-500')} style={{ width: `${pct}%` }} />
                  </div>
                  <span className="text-[8px] text-zinc-600 font-mono w-14 text-right">{formatTokens(a.consumed)}</span>
                </div>
              );
            })}
            {alloc.length > 12 && <div className="text-[8px] text-zinc-700">+{alloc.length - 12} more</div>}
          </div>
        </Surface>
      )}
    </div>
  );
}

function LegacyCeiling({ ctx, on }: { ctx: ApiCtx; on: boolean }) {
  return (
    <button
      onClick={() => { toggleCeiling(ctx).catch(() => {}); }}
      className={cx(
        'flex items-center justify-between gap-2 w-full px-3 py-2.5 rounded-xl border text-[10px] font-semibold uppercase tracking-wide transition select-none',
        on ? 'bg-red-950 text-red-400 border-red-800' : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:border-zinc-700',
      )}
    >
      <span>{on ? 'Emergency halt ON' : 'Emergency halt OFF'}</span>
      <span className="text-[8px] text-zinc-500 normal-case">(legacy global brake)</span>
    </button>
  );
}
