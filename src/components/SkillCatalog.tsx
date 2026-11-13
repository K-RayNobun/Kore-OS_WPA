// ── SkillCatalog ─────────────────────────────────────────────────────────────
// Catalogue des skills disponibles pour les sub-agents, avec indicateur visuel
// (badge coloré). Affiché dans un panneau latéral repliable (touche 's').

import { useStore } from '../store';
import { Search, SlidersHorizontal, Layers } from 'lucide-react';
import { Pill, Surface } from './ui';

export function SkillCatalog({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;

  const skills = useStore((s) => s.skills);

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end md:justify-center md:items-center bg-black/80 md:p-4" onClick={onClose}>
      <div
        className="w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-xl flex flex-col max-h-[90vh] overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-3 border-b border-zinc-900 shrink-0">
          <span className="text-xs font-bold uppercase tracking-wider text-zinc-300">Catalogue des skills</span>
          <button onClick={onClose} className="text-zinc-500 hover:text-white" aria-label="Close">
            <Layers size={16} />
          </button>
        </div>
        <div className="overflow-y-auto min-h-0 p-3">
          <div className="flex items-center gap-1.5 mb-3">
            <Search size={14} className="text-zinc-600" />
            <input
              type="text"
              placeholder="Rechercher une skill…"
              className="w-full bg-zinc-900 border border-zinc-800 rounded-lg pl-2 pr-3 py-1.5 text-xs font-mono focus:outline-none focus:border-emerald-700"
            />
          </div>
          {skills.length === 0 ? (
            <div className="py-6 text-center text-[9px] text-zinc-500">
              Aucune skill configurée.
            </div>
          ) : (
            <div className="space-y-1">
              {skills.map((skill) => (
                <div key={skill.id} className="flex items-center justify-between p-2 bg-zinc-900/30 rounded-lg hover:bg-zinc-900/50 transition cursor-pointer">
                  <div className="flex items-center gap-2">
                    <span className={`text-[9px] font-mono ${skill.color === 'emerald' ? 'text-emerald-400' : skill.color === 'amber' ? 'text-amber-400' : skill.color === 'red' ? 'text-red-400' : skill.color === 'cyan' ? 'text-cyan-400' : skill.color === 'indigo' ? 'text-indigo-300' : 'text-zinc-300'}`}>
                      {skill.name}
                    </span>
                  </div>
                  <Pill tone={skill.color as any} className="text-[8px]">
                    {skill.proficiency}%
                  </Pill>
                </div>
              ))}
            </div>
          )}
          <div className="mt-3 pt-3 border-t border-zinc-900/50 text-[8px] text-zinc-600">
            Survolez une skill pour voir sa description. Cliquez pour l'assigner à un worker.
          </div>
        </div>
      </div>
    </div>
  );
}
