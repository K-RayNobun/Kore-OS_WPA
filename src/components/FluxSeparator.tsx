// ── FluxA-FluxBSeparator ─────────────────────────────────────────────────────
// Séparateur visuel divisant l'espace de travail en deux colonnes parallèles
// (FLUX A à gauche, FLUX B à droite) lorsque la lane est SUMMER.
// Maintient l'isolation des lanes pour les travaux parallèles.

import { useStore } from '../store';
import type { LaneType } from '../types';

export function FluxSeparator() {
  const lane = useStore((s) => s.lane);

  if (lane !== 'SUMMER') return null;

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between mb-1 px-1">
        <span className="text-[8px] font-bold uppercase tracking-wide text-emerald-400">FLUX A</span>
        <span className="text-[8px] font-bold uppercase tracking-wide text-amber-400">FLUX B</span>
      </div>
      <div className="flex-1 relative">
        <div className="absolute left-1/2 top-0 bottom-0 w-px bg-zinc-800" />
      </div>
    </div>
  );
}
