// ── LaneSelector ─────────────────────────────────────────────────────────────
// Sélecteur de lane (WINTER / SUMMER) avec persistance dans le store.
// Affiche le label de la lane active avec deux boutons de bascule.
// Raccourci clavier : '1' = WINTER, '2' = SUMMER (géré dans App.tsx).

import { useEffect } from 'react';
import { Shield, GitBranch } from 'lucide-react';
import { useStore, storeApi } from '../store';
import type { LaneType } from '../types';
import { Pill } from './ui';

export function LaneSelector() {
  const lane = useStore((s) => s.lane);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      if (typing) return;
      if (e.key === '1') { e.preventDefault(); storeApi.setLane('WINTER'); return; }
      if (e.key === '2') { e.preventDefault(); storeApi.setLane('SUMMER'); return; }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const tone: 'emerald' | 'amber' = lane === 'WINTER' ? 'emerald' : 'amber';
  const icon = lane === 'WINTER' ? Shield : GitBranch;

  return (
    <div className="sticky top-0 z-20 bg-black/80 backdrop-blur border-b border-zinc-900 px-3 py-2 flex items-center justify-between">
      <div className="flex items-center gap-2 min-w-0">
        <div className="text-[9px] font-bold uppercase tracking-widest text-zinc-400">Lane</div>
        <div className="flex items-center gap-1">
          <LaneButton
            tone={lane === 'WINTER' ? 'emerald' : 'zinc'}
            onClick={() => storeApi.setLane('WINTER')}
          >
            <Shield size={11} className="mr-1" /> WINTER
          </LaneButton>
          <LaneButton
            tone={lane === 'SUMMER' ? 'amber' : 'zinc'}
            onClick={() => storeApi.setLane('SUMMER')}
          >
            <GitBranch size={11} className="mr-1" /> SUMMER
          </LaneButton>
        </div>
        <Pill tone={tone} className="ml-2 text-[9px]">
          {lane === 'WINTER' ? 'Flux unique' : 'Flux A · Flux B isolés'}
        </Pill>
      </div>
      <div className="text-[9px] text-zinc-600 font-mono">
        1 / 2 pour basculer
      </div>
    </div>
  );
}

// Helper button variant for LaneSelector (small pill-style button)
function LaneButton({ children, tone = 'zinc', onClick }: { children: React.ReactNode; tone?: 'zinc' | 'emerald' | 'amber' | 'red' | 'cyan' | 'indigo'; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`
        inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[9px] font-semibold uppercase tracking-wide transition select-none
        ${tone === 'emerald' ? 'bg-emerald-950/40 text-emerald-400 border-emerald-800 hover:bg-emerald-950/60' : ''}
        ${tone === 'amber' ? 'bg-amber-950/40 text-amber-400 border-amber-800 hover:bg-amber-950/60' : ''}
        ${tone === 'zinc' ? 'bg-zinc-900 text-zinc-500 border-zinc-800 hover:bg-zinc-800 hover:text-zinc-200' : ''}
      `}
    >
      {children}
    </button>
  );
}
