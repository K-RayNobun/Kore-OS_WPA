import { useEffect, useMemo, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Key, Globe, LayoutGrid, Radio, CalendarClock, Droplet, Settings, ShieldCheck, LogOut, Plus, Radar } from 'lucide-react';
import {
  getTelemetry, getMissions, getBudgetPool, getSchedules,
  getTags, getActiveCaptcha, getPolicy, onUnauthorized, replayOfflineQueue,
  normalizeGatewayUrl, verifyToken, type ApiCtx,
} from './api';
import { WsManager } from './ws';
import { DEFAULT_POLICY } from './policy';
import { useStore, storeApi } from './store';
import type { Mission, NavTab } from './types';
import { LaunchSheet } from './components/LaunchSheet';
import { FleetBoard } from './components/FleetBoard';
import { MissionDetail } from './components/MissionDetail';
import { BudgetPanel } from './components/BudgetPanel';
import { SchedulesPanel } from './components/SchedulesPanel';
import { AgentsTab } from './components/AgentsTab';
import { HealthHeader } from './components/HealthHeader';
import { InterventionQueue } from './components/InterventionQueue';
import { AlertCenter } from './components/AlertCenter';
import { JournalViewer } from './components/JournalViewer';
import { Modal, BrandMark, Surface, SectionTitle } from './components/ui';
import { cx } from './components/ui-lib';
import { CommandPalette } from './components/CommandPalette';
import { ShortcutHelp } from './components/ShortcutHelp';
import { setRefreshHandler } from './sync';

const NAV: { key: NavTab; label: string; icon: LucideIcon }[] = [
  { key: 'fleet', label: 'Fleet', icon: LayoutGrid },
  { key: 'monitor', label: 'Monitor', icon: Radio },
  { key: 'agents', label: 'Agents', icon: Radar },
  { key: 'schedules', label: 'Schedules', icon: CalendarClock },
  { key: 'budget', label: 'Budget', icon: Droplet },
  { key: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  // The token lives in session storage for the tab's lifetime; it reaches local
  // storage only when the operator ticks "remember this device" at login.
  const [token, setToken] = useState(() => sessionStorage.getItem('kore_token') || localStorage.getItem('kore_token') || '');
  const [vpsUrl, setVpsUrl] = useState(() => localStorage.getItem('kore_url') || '');
  const [auth, setAuth] = useState(() => !!(sessionStorage.getItem('kore_token') || localStorage.getItem('kore_token')) && !!localStorage.getItem('kore_url'));
  const [loginError, setLoginError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [tab, setTab] = useState<NavTab>('fleet');
  const [selected, setSelected] = useState<Mission | null>(null);
  const [showAlerts, setShowAlerts] = useState(false);
  const [composing, setComposing] = useState(false);
  const [help, setHelp] = useState(false);
  const [palette, setPalette] = useState(false);
  const wsRef = useRef<WsManager | null>(null);

  // Stable identity while the URL and token are unchanged: effects that depend
  // on ctx (WebSocket manager, polling) are not re-run on every render.
  const ctx: ApiCtx = useMemo(() => ({ baseUrl: vpsUrl, token }), [vpsUrl, token]);

  const disconnect = () => {
    localStorage.removeItem('kore_token');
    localStorage.removeItem('kore_url');
    localStorage.removeItem('kore_remember');
    sessionStorage.removeItem('kore_token');
    setToken('');
    setVpsUrl('');
    setSelected(null);
    setShowAlerts(false);
    setComposing(false);
    setAuth(false);
    setLoginError('Session fermée : le jeton a été refusé par la passerelle.');
    wsRef.current?.stop();
    storeApi.reset();
  };

  useEffect(() => onUnauthorized(disconnect), []);

  useEffect(() => {
    if (!auth) return;
    storeApi.setPolicy(DEFAULT_POLICY); // faithful preview until backend publishes weights
    getPolicy(ctx).then((p) => { if (p) storeApi.setPolicy(p); });
    getTags(ctx).then((t) => { if (t.length) storeApi.setTags(t); });

    let replaying = false;
    const refresh = async () => {
      if (navigator.onLine && storeApi.getState().pendingSync > 0 && !replaying) {
        replaying = true;
        try { await replayOfflineQueue(ctx); } finally { replaying = false; }
      }
      const tel = await getTelemetry(ctx); if (tel) storeApi.pushTelemetry(tel);
      const ms = await getMissions(ctx); if (ms.length) storeApi.upsertMissions(ms);
      const b = await getBudgetPool(ctx); if (b) storeApi.setBudget(b);
      const sc = await getSchedules(ctx); if (sc.length) storeApi.setSchedules(sc);
      const cap = await getActiveCaptcha(ctx);
      if (cap) storeApi.enqueueIntervention({ key: `${cap.id}-x`, type: 'captcha', taskId: cap.id, url: cap.url, createdAt: Date.now() });
    };
    refresh();
    setRefreshHandler(refresh);
    const id = setInterval(refresh, 3000);
    window.addEventListener('online', refresh);

    const ws = new WsManager(vpsUrl, token, refresh);
    ws.start();
    wsRef.current = ws;

    return () => { clearInterval(id); window.removeEventListener('online', refresh); ws.stop(); setRefreshHandler(() => {}); };
  }, [auth, vpsUrl, token, ctx]);

  // Global keyboard layer: palette, help, tab switching, fleet list nav, Esc.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      const mod = e.metaKey || e.ctrlKey;

      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p); return; }
      // Browsers reserve Ctrl/Cmd+N for a new window: the unmodified key opens the composer.
      if (!typing && !mod && e.key.toLowerCase() === 'n') { e.preventDefault(); if (auth) setComposing(true); return; }

      if (e.key === 'Escape') {
        if (composing) { setComposing(false); return; }
        if (selected) { setSelected(null); return; }
        if (showAlerts) { setShowAlerts(false); return; }
        if (palette) { setPalette(false); return; }
        if (help) { setHelp(false); return; }
        return;
      }

      if (typing || mod) return;

      if (e.key === '?') { e.preventDefault(); setHelp((h) => !h); return; }

      if (['1', '2', '3', '4', '5', '6'].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (NAV[idx]) setTab(NAV[idx].key);
        return;
      }

      // Fleet list navigation (only when no overlay is open)
      if (tab === 'fleet' && !selected && !composing && !showAlerts && !palette && !help) {
        const order = storeApi.getState().fleetOrder;
        if (!order.length) return;
        const cur = storeApi.getState().focusedMissionId;
        let i = cur ? order.indexOf(cur) : -1;
        if (e.key === 'j' || e.key === 'ArrowDown') {
          e.preventDefault();
          i = Math.min(order.length - 1, i + 1);
          storeApi.setFocusedMission(order[i]);
        } else if (e.key === 'k' || e.key === 'ArrowUp') {
          e.preventDefault();
          const ni = i - 1 < 0 ? 0 : i - 1;
          storeApi.setFocusedMission(order[ni]);
        } else if (e.key === 'Enter' && cur) {
          e.preventDefault();
          const m = storeApi.getState().missions[cur];
          if (m) setSelected(m);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [auth, tab, selected, composing, showAlerts, palette, help]);

  const liveSelected = useStore((s) => (selected ? s.missions[selected.missionId] : null));

  if (!auth) return <Login token={token} setToken={setToken} vpsUrl={vpsUrl} setVpsUrl={setVpsUrl} error={loginError} setError={setLoginError} verifying={verifying} setVerifying={setVerifying} onAuth={() => setAuth(true)} />;

  return (
    <div className="h-[100dvh] bg-black text-zinc-200 flex overflow-hidden">
      <Sidebar tab={tab} setTab={setTab} onDisconnect={disconnect} />

      <div className="flex-1 min-w-0 flex flex-col">
        <div className="mx-auto w-full max-w-2xl flex-1 flex flex-col min-h-0">
          <HealthHeader onAlerts={() => setShowAlerts(true)} />

          <main className="flex-1 overflow-y-auto min-h-0">
            {tab === 'fleet' && (
              <div className="space-y-3">
                <FleetToolbar onNew={() => setComposing(true)} />
                <FleetBoard onOpen={setSelected} />
              </div>
            )}
            {tab === 'monitor' && (
              <div className="space-y-3">
                <MonitorTab />
                <JournalViewer ctx={ctx} />
              </div>
            )}
            {tab === 'agents' && <AgentsTab ctx={ctx} />}
            {tab === 'schedules' && <SchedulesPanel ctx={ctx} />}
            {tab === 'budget' && <BudgetPanel ctx={ctx} />}
            {tab === 'settings' && <SettingsTab url={vpsUrl} onDisconnect={disconnect} />}
          </main>

          <BottomNav tab={tab} setTab={setTab} className="md:hidden" />
        </div>
      </div>

      {selected && liveSelected && (
        <MissionDetail ctx={ctx} mission={liveSelected} onClose={() => setSelected(null)} />
      )}
      <InterventionQueue ctx={ctx} />
      {showAlerts && <AlertCenter onClose={() => setShowAlerts(false)} />}

      {/* Mounted only while open: the query and the selection reset naturally. */}
      {palette && (
        <CommandPalette
          open
          onClose={() => setPalette(false)}
          onTab={setTab}
          onNew={() => setComposing(true)}
          onOpenMission={(id) => { const m = storeApi.getState().missions[id]; if (m) setSelected(m); }}
        />
      )}
      <ShortcutHelp open={help} onClose={() => setHelp(false)} />

      <Modal open={composing} onClose={() => setComposing(false)} maxWidth="max-w-md">
        <LaunchSheet ctx={ctx} onLaunched={() => { setComposing(false); setTab('fleet'); }} onClose={() => setComposing(false)} embedded />
      </Modal>
    </div>
  );
}

function NavItem({ n, active, onClick, vertical }: { n: typeof NAV[number]; active: boolean; onClick: () => void; vertical?: boolean }) {
  const Icon = n.icon;
  return (
    <button
      onClick={onClick}
      className={cx(
        'flex items-center gap-2.5 rounded-lg transition select-none text-[11px] font-semibold',
        vertical ? 'w-full px-3 py-2.5' : 'flex-col items-center gap-0.5 py-2 flex-1',
        active ? 'bg-emerald-950/60 text-emerald-400' : 'text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900/60',
      )}
    >
      <Icon size={vertical ? 16 : 17} />
      <span className={vertical ? '' : 'uppercase tracking-wider text-[9px]'}>{n.label}</span>
    </button>
  );
}

function Sidebar({ tab, setTab, onDisconnect }: { tab: NavTab; setTab: (t: NavTab) => void; onDisconnect: () => void }) {
  return (
    <aside className="hidden md:flex flex-col w-56 shrink-0 bg-zinc-950 border-r border-zinc-900">
      <div className="h-[52px] px-4 flex items-center gap-2 border-b border-zinc-900">
        <BrandMark />
        <span className="text-xs font-bold tracking-widest text-zinc-100">KORE OS</span>
      </div>
      <nav className="flex-1 p-2 space-y-1">
        {NAV.map((n) => (
          <NavItem key={n.key} n={n} active={tab === n.key} onClick={() => setTab(n.key)} vertical />
        ))}
      </nav>
      <div className="p-2 border-t border-zinc-900">
        <button onClick={onDisconnect} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-[11px] font-semibold text-zinc-500 hover:text-red-400 hover:bg-red-950/40 transition select-none">
          <LogOut size={16} /> Disconnect
        </button>
      </div>
    </aside>
  );
}

function BottomNav({ tab, setTab, className }: { tab: NavTab; setTab: (t: NavTab) => void; className?: string }) {
  return (
    <nav className={cx('shrink-0 bg-zinc-950 border-t border-zinc-900 grid grid-cols-5 pb-[env(safe-area-inset-bottom)]', className)}>
      {NAV.map((n) => (
        <NavItem key={n.key} n={n} active={tab === n.key} onClick={() => setTab(n.key)} />
      ))}
    </nav>
  );
}

function FleetToolbar({ onNew }: { onNew: () => void }) {
  const missions = useStore((s) => s.missions);
  const list = Object.values(missions);
  const count = list.length;
  const running = list.filter((m) => m.status === 'RUNNING').length;
  const awaiting = list.filter((m) => m.status === 'AWAITING_HUMAN').length;
  return (
    <div className="sticky top-0 z-10 bg-black/80 backdrop-blur border-b border-zinc-900 px-3 py-2 flex items-center gap-2">
      <div className="min-w-0">
        <div className="text-xs font-bold uppercase tracking-widest text-zinc-200">Fleet</div>
        <div className="text-[9px] text-zinc-500 font-mono">{count} missions · {running} running{awaiting ? ` · ${awaiting} awaiting` : ''}</div>
      </div>
      <button
        onClick={onNew}
        className="ml-auto flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-2 rounded-lg text-[10px] font-bold uppercase tracking-wide transition select-none"
      >
        <Plus size={13} /> New
      </button>
    </div>
  );
}

function MonitorTab() {
  const global = useStore((s) => s.cognition['global'] ?? []);
  const telemetry = useStore((s) => s.telemetry);
  const history = useStore((s) => s.telemetryHistory);
  const cpu = history.map((h) => h.cpu);
  const ram = history.map((h) => h.ramPct);
  const tok = history.map((h) => h.tokens);

  return (
    <div className="p-3 space-y-3">
      {telemetry && (
        <Surface className="p-3">
          <SectionTitle hint="live">Telemetry</SectionTitle>
          <div className="grid grid-cols-2 gap-2">
            <Metric label="CPU" value={`${telemetry.cpu}%`} tone="emerald" spark={cpu} color="#34d399" />
            <Metric label="RAM" value={telemetry.ramTotal > 0 ? `${Math.round((telemetry.ramUsed / telemetry.ramTotal) * 100)}%` : '—'} tone="cyan" spark={ram} color="#22d3ee" />
            <Metric label="Tokens" value={(telemetry.inputTokens + telemetry.outputTokens).toLocaleString()} tone="amber" spark={tok} color="#f59e0b" />
            <Metric label="Burn rate" value={`${telemetry.burnRate}/m`} tone="zinc" />
          </div>
        </Surface>
      )}
      <Surface className="p-3">
        <SectionTitle>Engine cognition stream</SectionTitle>
        <div className="font-mono text-[11px] min-h-[180px] max-h-[45vh] overflow-y-auto">
          {global.length === 0 ? (
            <div className="text-zinc-600 py-8 text-center">Awaiting incoming engine frames…</div>
          ) : (
            global.slice().reverse().map((e, i) => (
              <div key={i} className="border-b border-zinc-900 pb-1.5 mb-1.5">
                <div className="text-emerald-400"><span className="text-zinc-600">INTENT:</span> {e.intent}</div>
                {e.rationale && <div className="text-zinc-300 whitespace-pre-wrap leading-relaxed">{e.rationale}</div>}
              </div>
            ))
          )}
        </div>
      </Surface>
    </div>
  );
}

function Metric({ label, value, tone, spark, color }: { label: string; value: string; tone: 'emerald' | 'cyan' | 'amber' | 'zinc'; spark?: number[]; color?: string }) {
  return (
    <div className="bg-zinc-900/40 border border-zinc-800 rounded-lg p-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[9px] text-zinc-500 uppercase tracking-wide">{label}</span>
        {spark && spark.length >= 2 && <Sparkline values={spark} color={color ?? '#34d399'} />}
      </div>
      <div className={cx('text-sm font-mono mt-0.5', TONE_TEXT[tone])}>{value}</div>
    </div>
  );
}

const TONE_TEXT: Record<'emerald' | 'cyan' | 'amber' | 'zinc', string> = {
  emerald: 'text-emerald-400',
  cyan: 'text-cyan-400',
  amber: 'text-amber-400',
  zinc: 'text-zinc-300',
};

function Sparkline({ values, color }: { values: number[]; color: string }) {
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

function SettingsTab({ url, onDisconnect }: { url: string; onDisconnect: () => void }) {
  const conn = useStore((s) => s.connection);
  const policy = useStore((s) => s.policy);
  return (
    <div className="p-3 space-y-3">
      <Surface className="p-3 space-y-1">
        <SectionTitle>Gateway</SectionTitle>
        <div className="text-xs font-mono text-zinc-200 break-all">{url}</div>
        <div className="text-[10px] text-zinc-600 font-mono">cognition {conn.cognition} · intervention {conn.intervention}</div>
      </Surface>
      <Surface className="p-3 space-y-1">
        <SectionTitle>Policy · priority weights</SectionTitle>
        {policy && <div className="text-[11px] font-mono text-zinc-300">u·{policy.weightUrgency} i·{policy.weightImportance} reserve {(policy.reservePct * 100).toFixed(0)}%</div>}
        <div className="text-[9px] text-zinc-600">The backend owns the canonical priority; this mirrors its published weights for preview.</div>
      </Surface>
      <Surface className="p-3">
        <SectionTitle>Security</SectionTitle>
        <div className="text-[10px] text-zinc-400 leading-relaxed">The token is kept for this tab only (session storage) unless "Remember this device" was ticked at login. A gateway 401 or a refused live stream signs you out automatically. Offline commands are parked on this device and replayed with their idempotency key.</div>
      </Surface>
      <button onClick={onDisconnect} className="w-full flex items-center justify-center gap-1.5 bg-zinc-900 hover:bg-red-950/50 text-zinc-400 hover:text-red-400 border border-zinc-800 rounded-lg py-2.5 text-[11px] font-semibold uppercase tracking-wide transition select-none">
        <LogOut size={14} /> Disconnect
      </button>
    </div>
  );
}

function Login({ token, setToken, vpsUrl, setVpsUrl, error, setError, verifying, setVerifying, onAuth }: {
  token: string; setToken: (v: string) => void; vpsUrl: string; setVpsUrl: (v: string) => void;
  error: string; setError: (v: string) => void; verifying: boolean; setVerifying: (v: boolean) => void; onAuth: () => void;
}) {
  const [remember, setRemember] = useState(() => localStorage.getItem('kore_remember') === '1');

  const handle = async () => {
    setError('');
    let baseUrl: string;
    try {
      baseUrl = normalizeGatewayUrl(vpsUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Adresse de passerelle invalide');
      return;
    }
    const cleanToken = token.trim();
    if (!cleanToken) { setError('Le jeton d\'accès est requis'); return; }

    setVerifying(true);
    try {
      // Nothing is stored before the gateway has accepted the address + token pair.
      if (!(await verifyToken({ baseUrl, token: cleanToken }))) {
        setError('La passerelle a refusé ce jeton, ou elle ne répond pas à cette adresse');
        return;
      }
      sessionStorage.setItem('kore_token', cleanToken);
      if (remember) localStorage.setItem('kore_token', cleanToken);
      else localStorage.removeItem('kore_token');
      localStorage.setItem('kore_url', baseUrl);
      localStorage.setItem('kore_remember', remember ? '1' : '0');
      setToken(cleanToken);
      setVpsUrl(baseUrl);
      onAuth();
    } catch {
      setError('Passerelle injoignable : vérifiez l\'adresse');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="h-[100dvh] bg-black text-zinc-200 flex flex-col items-center justify-center p-6">
      <form
        onSubmit={(e) => { e.preventDefault(); if (!verifying) handle(); }}
        className="w-full max-w-sm space-y-5 bg-zinc-950 p-6 border border-zinc-900 rounded-2xl"
      >
        <div className="flex flex-col items-center gap-2">
          <BrandMark size={40} />
          <h1 className="text-sm font-bold tracking-widest uppercase text-zinc-200">Kore Control Center</h1>
          <p className="text-[10px] text-zinc-500 text-center">Connect to your Core gateway to command the fleet.</p>
        </div>
        <div className="space-y-3">
          <div>
            <label htmlFor="kore-gateway" className="block text-[10px] font-mono text-zinc-500 mb-1">VPS Gateway Endpoint</label>
            <div className="relative">
              <Globe className="absolute left-3 top-2.5 text-zinc-600" size={14} />
              <input
                id="kore-gateway"
                type="text"
                inputMode="url"
                autoComplete="url"
                placeholder="https://kore.example.com:3000"
                value={vpsUrl}
                onChange={(e) => setVpsUrl(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg pl-9 pr-3 py-2 text-xs font-mono focus:outline-none focus:border-emerald-700"
              />
            </div>
          </div>
          <div>
            <label htmlFor="kore-token" className="block text-[10px] font-mono text-zinc-500 mb-1">Core Auth Token</label>
            <div className="relative">
              <Key className="absolute left-3 top-2.5 text-zinc-600" size={14} />
              <input
                id="kore-token"
                type="password"
                autoComplete="current-password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg pl-9 pr-3 py-2 text-xs font-mono focus:outline-none focus:border-emerald-700"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-[10px] text-zinc-400 cursor-pointer select-none">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="accent-emerald-600" />
            Remember this device (keeps the token in local storage)
          </label>
        </div>
        {error && <div role="alert" className="text-[10px] text-red-400 font-mono text-center">{error}</div>}
        <button type="submit" disabled={verifying} className="w-full bg-zinc-100 text-black py-2.5 rounded-lg text-xs font-bold uppercase tracking-wider transition hover:bg-white disabled:opacity-50 flex items-center justify-center gap-1.5 select-none">
          <ShieldCheck size={14} /> {verifying ? 'Checking…' : 'Link Core'}
        </button>
      </form>
    </div>
  );
}
