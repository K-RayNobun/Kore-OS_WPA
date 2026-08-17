import { useStore } from '../store';
import type { SocketStatus, GatewayHealth } from '../types';
import { Activity, Cpu, MemoryStick, CircleAlert, Wifi, WifiOff } from 'lucide-react';
import { BrandMark } from './ui';

const SOCK: Record<SocketStatus, { c: string; t: string }> = {
  connecting: { c: 'text-amber-400', t: 'connecting' },
  live: { c: 'text-emerald-400', t: 'live' },
  reconnecting: { c: 'text-amber-400', t: 'reconnecting' },
  closed: { c: 'text-red-400', t: 'down' },
};

function Sparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return <svg viewBox="0 0 60 16" className="w-14 h-4" />;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = max - min || 1;
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * 60;
    const y = 16 - ((v - min) / span) * 14 - 1;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return (
    <svg viewBox="0 0 60 16" className="w-14 h-4" preserveAspectRatio="none">
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1" />
    </svg>
  );
}

export function HealthHeader({ onAlerts }: { onAlerts: () => void }) {
  const conn = useStore((s) => s.connection);
  const telemetry = useStore((s) => s.telemetry);
  const history = useStore((s) => s.telemetryHistory);
  const alerts = useStore((s) => s.alerts);
  const missions = useStore((s) => s.missions);

  const cog = SOCK[conn.cognition];
  const iv = SOCK[conn.intervention];
  const gateway: { c: string; t: GatewayHealth; label: string } = conn.gateway === 'down'
    ? { c: 'text-red-400', t: 'down', label: 'Offline' }
    : conn.gateway === 'stale'
      ? { c: 'text-amber-400', t: 'stale', label: 'Stale' }
      : { c: 'text-emerald-400', t: 'ok', label: 'Online' };

  const cpu = history.map((h) => h.cpu);
  const ram = history.map((h) => h.ramPct);
  const tok = history.map((h) => h.tokens);

  const unread = alerts.filter((a) => !a.read).length;
  const running = Object.values(missions).filter((m) => m.status === 'RUNNING').length;
  const awaiting = Object.values(missions).filter((m) => m.status === 'AWAITING_HUMAN').length;

  return (
    <div className="bg-zinc-950 border-b border-zinc-900 px-3 py-2 flex items-center gap-3">
      <div className="md:hidden"><BrandMark size={20} /></div>

      <div className="flex items-center gap-1.5">
        {conn.gateway === 'down' ? <WifiOff size={13} className={gateway.c} /> : <Wifi size={13} className={gateway.c} />}
        <span className={`text-[9px] font-mono font-semibold uppercase tracking-wide ${gateway.c}`}>{gateway.label}</span>
      </div>

      <div className="hidden sm:flex items-center gap-1 text-[9px] font-mono text-zinc-500">
        <Activity size={11} className={iv.c} /><span className={iv.c}>{iv.t}</span>
        <Activity size={11} className={cog.c} /><span className={cog.c}>{cog.t}</span>
      </div>

      <div className="ml-auto flex items-center gap-3">
        {telemetry ? (
          <div className="hidden sm:flex items-center gap-2.5">
            <div className="flex items-center gap-1 text-[9px] text-zinc-400 font-mono" title="CPU">
              <Cpu size={11} />{telemetry.cpu}%<Sparkline values={cpu} color="#34d399" />
            </div>
            <div className="flex items-center gap-1 text-[9px] text-zinc-400 font-mono" title="RAM">
              <MemoryStick size={11} />{telemetry.ramTotal > 0 ? Math.round((telemetry.ramUsed / telemetry.ramTotal) * 100) : 0}%<Sparkline values={ram} color="#22d3ee" />
            </div>
          </div>
        ) : null}

        {running > 0 && <span className="text-[9px] font-mono text-emerald-400" title="Running">▶{running}</span>}
        {awaiting > 0 && <span className="text-[9px] font-mono text-red-400" title="Awaiting human">⏸{awaiting}</span>}

        <button onClick={onAlerts} className="relative text-zinc-500 hover:text-white transition" aria-label="Alerts">
          <CircleAlert size={15} />
          {unread > 0 && (
            <span className="absolute -top-1.5 -right-1.5 bg-red-500 text-white text-[7px] font-bold rounded-full w-3.5 h-3.5 flex items-center justify-center">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
