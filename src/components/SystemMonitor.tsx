// ── SystemMonitor ────────────────────────────────────────────────────────────
// Monitoring VPS temps réel (pas d'IA) : CPU, RAM, taux de consommation tokens,
// état de la connexion. Rafraîchissement toutes les 3 secondes depuis le store.

import { useEffect } from 'react';
import { Cpu, Wifi, AlertTriangle } from 'lucide-react';
import { useStore } from '../store';
import { Stat, Surface } from './ui';

export function SystemMonitor() {
  const telemetry = useStore((s) => s.telemetry);
  const gateway = useStore((s) => s.connection.gateway);

  useEffect(() => {
    const id = setInterval(() => {
      // Le télémetrie est poussée depuis le backend via l'intervalle de refresh dans App.tsx
      // Ce composant se contente de lire le store (pas d'IA, pas d'appel API direct)
    }, 3000);
    return () => clearInterval(id);
  }, []);

  const ramPct = telemetry && telemetry.ramTotal > 0
    ? Math.round((telemetry.ramUsed / telemetry.ramTotal) * 100)
    : 0;

  const gatewayTone = gateway === 'ok' ? 'emerald' : gateway === 'stale' ? 'amber' : 'red';
  const gatewayIcon = gateway === 'ok' ? Wifi : gateway === 'stale' ? AlertTriangle : AlertTriangle;

  return (
    <Surface className="p-2.5">
      <div className="flex items-center gap-2 mb-2">
        <Cpu size={12} className="text-zinc-500" />
        <span className="text-[9px] font-bold uppercase tracking-wide text-zinc-300">VPS Monitor</span>
        <span className={`ml-auto text-[9px] font-mono ${gatewayTone === 'emerald' ? 'text-emerald-400' : 'text-red-400'}`}>
          {gateway === 'ok' ? 'Live' : gateway === 'stale' ? 'Stale' : 'Down'}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <Stat
          label="CPU"
          value={telemetry ? `${telemetry.cpu}%` : '—'}
          tone="emerald"
        />
        <Stat
          label="RAM"
          value={telemetry ? `${ramPct}%` : '—'}
          tone="cyan"
          sub={telemetry ? `${Math.round(telemetry.ramUsed / 1024)}/${Math.round(telemetry.ramTotal / 1024)} Mo` : undefined}
        />
        <Stat
          label="Tokens"
          value={telemetry ? (telemetry.inputTokens + telemetry.outputTokens).toLocaleString() : '—'}
          tone="amber"
        />
        <Stat
          label="Burn rate"
          value={telemetry ? `${telemetry.burnRate}/m` : '—'}
          tone="zinc"
        />
      </div>
    </Surface>
  );
}
