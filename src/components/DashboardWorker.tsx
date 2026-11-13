// ── DashboardWorker ──────────────────────────────────────────────────────────
// Affiche une carte worker avec rôle, statut, mission actuelle, progression,
// narration de finalité métier (MissionPurpose) et code couleur par rôle.

import { useEffect } from 'react';
import { User, Clock, AlertCircle, Check, Ban, Zap } from 'lucide-react';
import { useStore } from '../store';
import type { Worker, WorkerRole, WorkerStatus } from '../types';
import { Pill, Surface } from './ui';

const ROLE_ICON: Record<WorkerRole, React.ComponentType<any>> = {
  admin: User,
  supervisor: Zap,
  worker: Clock,
  cron: Ban,
  researcher: Check,
};

const ROLE_COLOR: Record<WorkerRole, string> = {
  admin: '#34d399',      // emerald
  supervisor: '#22d3ee', // cyan
  worker: '#f59e0b',     // amber
  cron: '#a1a1aa',       // zinc
  researcher: '#a78bfa', // indigo
};

const STATUS_TONE: Record<WorkerStatus, string> = {
  QUEUED: 'zinc',
  RUNNING: 'emerald',
  PAUSED: 'amber',
  BLOCKED: 'red',
  IDLE: 'zinc',
  COMPLETED: 'cyan',
  FAILED: 'red',
};

interface DashboardWorkerProps {
  worker: Worker;
  missionPrompt?: string | null;
}

export function DashboardWorker({ worker, missionPrompt }: DashboardWorkerProps) {
  const Icon = ROLE_ICON[worker.role] || User;
  const roleColor = ROLE_COLOR[worker.role];
  const statusTone = STATUS_TONE[worker.status] ?? 'zinc';

  // Indicateur de pulsation si RUNNING
  const pulseClass = worker.status === 'RUNNING' ? 'animate-pulse' : '';

  return (
    <Surface className="p-3 border-l-2 hover:border-zinc-700 transition-colors group cursor-pointer">
      {/* En-tête : rôle + statut + couleur du modèle */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1.5">
          <Icon size={12} className={`text-zinc-500 group-hover:text-zinc-300`} />
          <span className={`text-[9px] font-bold uppercase tracking-wide ${pulseClass}`} style={{ color: roleColor }}>
            {worker.role.toUpperCase()}
          </span>
        </div>
        <Pill tone={statusTone as any} className="text-[8px]">
          {worker.status}
        </Pill>
      </div>

      {/* Mission en cours */}
      {worker.missionId && (
        <div className="mb-2">
          <div className="text-[8px] text-zinc-500 uppercase tracking-wide mb-1">Mission</div>
          <div className="text-[10px] font-mono text-zinc-200 truncate max-w-full">
            {missionPrompt ?? worker.missionId}
          </div>
        </div>
      )}

      {/* Narration de finalité métier */}
      {worker.purposeNarration && (
        <div className="mb-2 p-2 bg-zinc-900/20 border border-zinc-800 rounded-lg">
          <div className="text-[8px] text-emerald-500 uppercase tracking-wide mb-1">Finalité</div>
          <div className="text-[10px] text-zinc-300 leading-relaxed italic">
            {worker.purposeNarration}
          </div>
        </div>
      )}

      {/* Skills assignées */}
      {worker.skillIds.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2">
          {worker.skillIds.map((skillId) => (
            <span key={skillId} className="bg-zinc-800 border border-zinc-700 rounded-full px-1.5 py-0.5 text-[8px] text-zinc-400 font-mono">
              #{skillId}
            </span>
          ))}
        </div>
      )}

      {/* Pied de lane */}
      <div className="flex items-center justify-between pt-2 border-t border-zinc-800/50">
        <span className="text-[8px] text-zinc-600 font-mono uppercase tracking-wide">
          Lane {worker.lane}
        </span>
        <div className="flex items-center gap-1">
          <span className={`w-1.5 h-1.5 rounded-full ${worker.status === 'RUNNING' ? 'bg-emerald-400 animate-pulse' : 'bg-zinc-700'}`} />
        </div>
      </div>
    </Surface>
  );
}
