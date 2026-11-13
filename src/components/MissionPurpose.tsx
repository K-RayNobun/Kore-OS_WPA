// ── MissionPurpose ───────────────────────────────────────────────────────────
// Affiche la narration de finalité métier d'une mission : pourquoi ce worker
// exécute cette tâche, reliée aux attributs de mission et aux poids de politique.
// S'affiche sous la carte worker ou sous le MissionCard.

import { useStore } from '../store';
import type { MissionPurpose } from '../types';
import { Surface } from './ui';

interface MissionPurposeProps {
  missionId: string;
  priority?: number;
}

export function MissionPurpose({ missionId, priority }: MissionPurposeProps) {
  const narration = useStore((s) => s.purposeNarration[missionId]);

  if (!narration) return null;

  return (
    <Surface className="p-2.5 border border-emerald-900/40 bg-emerald-950/10">
      <div className="flex items-center gap-1.5 mb-1">
        <span className="text-[8px] font-bold uppercase tracking-wide text-emerald-400">Finalité métier</span>
        {priority !== undefined && (
          <span className={`text-[8px] font-bold px-1.5 py-0.5 rounded ${priority >= 3 ? 'bg-red-900/30 text-red-400 border border-red-800' : 'bg-zinc-800/50 text-zinc-500 border border-zinc-700'}`}>
            P{String(priority)}
          </span>
        )}
      </div>
      <div className="text-[10px] text-zinc-300 leading-relaxed italic">
        {narration}
      </div>
    </Surface>
  );
}
