// ── Agents tab: the managed agent fleet ─────────────────────────────────────
// The administrator's view of every AI harness working on the VPS: who is
// registered, alive (last heartbeat), busy (current mission), and which skills
// each agent has been granted. Skills come from the shared library.

import { useEffect, useState } from 'react';
import { Bot, Plus, Trash2, Radar, Zap } from 'lucide-react';
import type { ApiCtx } from '../api';
import { getHarnesses, getSkills, registerHarness, unregisterHarness, ensureOk } from '../api';
import type { HarnessRecord, SkillRecord } from '../types';
import { useStore, storeApi } from '../store';
import { Surface, SectionTitle, EmptyState, Pill } from './ui';
import { cx } from './ui-lib';

const STATUS_TONE: Record<HarnessRecord['status'], 'emerald' | 'amber' | 'red' | 'cyan' | 'zinc'> = {
  ACTIVE: 'emerald',
  IDLE: 'cyan',
  BUSY: 'amber',
  OFFLINE: 'red',
  DEAD: 'zinc',
};

function since(iso: string | null): string {
  if (!iso) return 'jamais';
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return `il y a ${s} s`;
  if (s < 3600) return `il y a ${Math.round(s / 60)} min`;
  if (s < 86400) return `il y a ${Math.round(s / 3600)} h`;
  return `il y a ${Math.round(s / 86400)} j`;
}

export function AgentsTab({ ctx }: { ctx: ApiCtx }) {
  const harnesses = useStore((s) => s.harnesses);
  const skills = useStore((s) => s.skills);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', kind: 'claude-code', endpoint: '', capabilities: '' });

  const load = async () => {
    try {
      const [hs, sk] = await Promise.all([getHarnesses(ctx), getSkills(ctx)]);
      storeApi.setHarnesses(hs);
      storeApi.setSkills(sk);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Flotte indisponible');
    }
  };

  // The fleet also arrives live through the intervention socket (fleet_update).
  // Polling stays as a fallback: the set-state happens in the async callback,
  // not during the effect body itself.
  useEffect(() => {
    let live = true;
    const load = async () => {
      try {
        const [hs, sk] = await Promise.all([getHarnesses(ctx), getSkills(ctx)]);
        if (!live) return;
        storeApi.setHarnesses(hs);
        storeApi.setSkills(sk);
        setError('');
      } catch (err) {
        if (live) setError(err instanceof Error ? err.message : 'Flotte indisponible');
      }
    };
    void load();
    const id = setInterval(() => void load(), 30000);
    return () => { live = false; clearInterval(id); };
  }, [ctx]);

  const submit = async () => {
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      await ensureOk(await registerHarness(ctx, {
        name: form.name.trim(),
        kind: form.kind.trim() || undefined,
        endpoint: form.endpoint.trim() || undefined,
        capabilities: form.capabilities ? form.capabilities.split(',').map((c) => c.trim()).filter(Boolean) : [],
      }));
      setCreating(false);
      setForm({ name: '', kind: 'claude-code', endpoint: '', capabilities: '' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement refusé');
    }
    setSaving(false);
  };

  const remove = async (id: string) => {
    try {
      await ensureOk(await unregisterHarness(ctx, id));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression refusée');
    }
  };

  const active = harnesses.filter((h) => h.status === 'ACTIVE' || h.status === 'BUSY').length;

  return (
    <div className="p-3 space-y-3">
      <SectionTitle
        icon={Radar}
        action={
          <button onClick={() => setCreating((v) => !v)} className="flex items-center gap-1 px-2 py-1 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-[10px] text-zinc-300">
            <Plus size={11} /> Inscrire
          </button>
        }
        hint={`${active}/${harnesses.length} actifs`}
      >
        Agents gérés
      </SectionTitle>

      {error && <div role="alert" className="text-[10px] text-red-400 bg-red-950/40 border border-red-900 rounded-lg px-2 py-1.5">{error}</div>}

      {creating && (
        <Surface className="p-3 space-y-2">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Nom de l'agent (ex. claude-code-1)" className="bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-1.5 text-[11px] text-zinc-200" />
            <input value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} placeholder="Type (claude-code, bot…)" className="bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-1.5 text-[11px] text-zinc-200" />
          </div>
          <input value={form.endpoint} onChange={(e) => setForm({ ...form, endpoint: e.target.value })} placeholder="Adresse de contact (optionnel)" className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-1.5 text-[11px] text-zinc-200" />
          <input value={form.capabilities} onChange={(e) => setForm({ ...form, capabilities: e.target.value })} placeholder="Capacités, séparées par des virgules (ex. code, git, tests)" className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-1.5 text-[11px] text-zinc-200" />
          <div className="flex gap-2 justify-end">
            <button onClick={() => setCreating(false)} className="px-2 py-1 text-[10px] text-zinc-400 hover:text-zinc-200">Annuler</button>
            <button onClick={() => void submit()} disabled={saving || !form.name.trim()} className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 rounded-lg text-[10px] font-bold text-black">
              {saving ? 'Enregistrement…' : 'Inscrire l’agent'}
            </button>
          </div>
        </Surface>
      )}

      {harnesses.length === 0 && !creating ? (
        <EmptyState icon={Bot} title="Aucun agent inscrit" hint="Inscrivez un premier harness (Claude Code, worker, bot) pour que l'administrateur puisse lui confier du travail." />
      ) : (
        <div className="space-y-2">
          {harnesses.map((h) => (
            <Surface key={h.id} className="p-2.5 flex items-center gap-3">
              <div className="shrink-0">
                <Pill tone={STATUS_TONE[h.status] ?? 'zinc'}>{h.status.toLowerCase()}</Pill>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[12px] text-zinc-100 font-semibold truncate">{h.name}</span>
                  <span className="text-[9px] font-mono text-zinc-600">{h.kind}</span>
                </div>
                <div className="text-[9px] text-zinc-500 truncate">
                  battement {since(h.last_heartbeat_at)}
                  {h.current_mission_id ? ` · mission ${h.current_mission_id}` : ''}
                  {h.capabilities.length ? ` · ${h.capabilities.join(', ')}` : ''}
                </div>
                {h.skills.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1">
                    {h.skills.slice(0, 6).map((s) => (
                      <span key={s} className="text-[8px] font-mono text-cyan-400/90 bg-cyan-950/50 border border-cyan-900 rounded px-1 py-0.5">{s}</span>
                    ))}
                  </div>
                )}
              </div>
              <button onClick={() => void remove(h.id)} title="Retirer de la flotte" className={cx('p-1.5 rounded-lg text-zinc-600 hover:text-red-400 hover:bg-red-950/40')}>
                <Trash2 size={13} />
              </button>
            </Surface>
          ))}
        </div>
      )}

      <SectionTitle icon={Zap} hint={`${skills.length} compétence(s)`}>
        Bibliothèque de skills
      </SectionTitle>
      {skills.length === 0 ? (
        <EmptyState icon={Zap} title="Bibliothèque vide" hint="Les skills sont créés par l'administrateur ou appris par les agents pendant les missions ; ils sont ensuite attribués aux harness." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {skills.map((s: SkillRecord) => (
            <Surface key={s.id} className="p-2.5">
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-zinc-100 font-semibold truncate">{s.name}</span>
                <span className="text-[8px] font-mono text-zinc-600 shrink-0">{s.id}</span>
              </div>
              {s.description && <p className="text-[9px] text-zinc-500 mt-0.5 line-clamp-2">{s.description}</p>}
              {s.capabilities.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1">
                  {s.capabilities.slice(0, 6).map((c) => (
                    <span key={c} className="text-[8px] font-mono text-emerald-400/80 bg-emerald-950/40 border border-emerald-900 rounded px-1 py-0.5">{c}</span>
                  ))}
                </div>
              )}
            </Surface>
          ))}
        </div>
      )}
    </div>
  );
}
