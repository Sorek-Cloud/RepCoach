import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { db } from '../../db/db';
import { acceptProposal, rejectProposal, runCoachNow, snoozeProposal } from '../../db/actions';
import { applyChanges, describeChange, targetLabel, type ExMap } from '../../domain/program';
import type { Change, ProgramVersion, Proposal, RejectReason } from '../../domain/types';
import { useActiveVersion, useExMap, useSettings } from '../hooks';
import { navigate } from '../router';
import { Empty, Header, Icon, NumInput, Sheet, fmtDate, useToast } from '../components/ui';

const KIND_LABEL: Record<string, string> = {
  increase: 'Progress',
  struggle: 'Adjust',
  plateau: 'Plateau',
  block: 'New block',
  deload: 'Recovery',
  endDeload: 'Recovery',
  pain: 'Pain',
  skip: 'Skipped',
  balance: 'Balance',
  schedule: 'Schedule',
  equipment: 'Equipment',
  trainer: 'Trainer'
};

export function Coach() {
  const pending = useLiveQuery(() => db.proposals.where('status').equals('pending').reverse().sortBy('createdAt'), []);
  const snoozed = useLiveQuery(() => db.proposals.where('status').equals('snoozed').toArray(), []);
  const recent = useLiveQuery(async () => (await db.proposals.where('status').anyOf('accepted', 'rejected').toArray()).sort((a, b) => (b.resolvedAt ?? 0) - (a.resolvedAt ?? 0)).slice(0, 15), []);
  const version = useActiveVersion();
  const ex = useExMap();
  const settings = useSettings();
  const [toast, show] = useToast();
  const [busy, setBusy] = useState(false);
  if (!pending || !version || !ex) return null;

  // Big structural proposals first.
  const order = ['trainer', 'block', 'deload', 'endDeload', 'schedule', 'pain', 'equipment', 'skip', 'plateau', 'struggle', 'increase', 'balance'];
  const sorted = [...pending].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));

  return (
    <>
      <Header
        title="Coach"
        sub={`${version.label}${version.deload ? ' · deload week' : ''} · v${version.number}`}
        right={
          <button
            className="btn sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const n = await runCoachNow();
              setBusy(false);
              show(n.length ? `${n.length} new suggestion${n.length > 1 ? 's' : ''}` : 'No new suggestions — keep training!');
            }}
          >
            {busy ? 'Checking…' : 'Check now'}
          </button>
        }
      />
      <p className="small muted" style={{ marginTop: 0 }}>
        The coach reads your logs and suggests changes. <b style={{ color: 'var(--text)' }}>Nothing changes until you approve it.</b>{' '}
        {settings.coachTiming === 'afterWorkout' ? 'It checks after every workout.' : 'It checks at your weekly check-in.'}
      </p>

      {settings.trainerEnabled ? (
        <div className="card trainer-card">
          <div className="row" style={{ gap: 10, marginBottom: 10 }}>
            <span style={{ color: 'var(--accent)' }}>{Icon.chat}</span>
            <div className="grow">
              <div style={{ fontWeight: 700 }}>Your AI trainer</div>
              <div className="small muted">Questions, form, pain, goals. Changes still need your OK.</div>
            </div>
          </div>
          <div className="btn-row">
            <button className="btn primary sm" onClick={() => navigate('trainer')}>
              Chat
            </button>
            <button className="btn sm" onClick={() => navigate('trainer/review')}>
              Weekly review
            </button>
          </div>
        </div>
      ) : null}

      <div className="btn-row" style={{ marginBottom: 12 }}>
        {!settings.trainerEnabled && (
          <button className="btn sm" onClick={() => navigate('trainer')}>
            AI trainer
          </button>
        )}
        <button className="btn sm" onClick={() => navigate('checkin')}>
          Weekly check-in
        </button>
        <button className="btn sm" onClick={() => navigate('versions')}>
          Program history
        </button>
      </div>

      {sorted.length === 0 ? (
        <Empty>
          <div style={{ fontSize: 40 }}>✓</div>
          <div style={{ fontWeight: 700, color: 'var(--text)' }}>All caught up</div>
          <div className="small">Keep logging workouts. The coach will suggest changes when your data supports them.</div>
        </Empty>
      ) : (
        sorted.map((p) => <ProposalCard key={p.id} p={p} ex={ex} version={version} unit={settings.unit} onDone={show} />)
      )}

      {snoozed && snoozed.length > 0 && (
        <>
          <div className="section-title">Snoozed</div>
          <div className="list">
            {snoozed.map((p) => (
              <div key={p.id} className="list-item">
                <div className="grow">
                  <div className="title small">{p.title}</div>
                  <div className="tiny muted">Back on {fmtDate(p.snoozeUntil ?? 0)}</div>
                </div>
                <button className="btn sm" onClick={() => db.proposals.update(p.id!, { status: 'pending', snoozeUntil: undefined })}>
                  Review now
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {recent && recent.length > 0 && (
        <>
          <div className="section-title">Recent decisions</div>
          <div className="list">
            {recent.map((p) => (
              <div key={p.id} className="list-item">
                <span className={`pill ${p.status === 'accepted' ? 'good' : 'bad'}`}>{p.status === 'accepted' ? 'Accepted' : 'Rejected'}</span>
                <div className="grow">
                  <div className="small ellipsis">{p.title}</div>
                  <div className="tiny muted">
                    {fmtDate(p.resolvedAt ?? p.createdAt)}
                    {p.rejectReason ? ` · ${p.rejectReason}` : ''}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      {toast}
    </>
  );
}

function ProposalCard({ p, ex, version, unit, onDone }: { p: Proposal; ex: ExMap; version: ProgramVersion; unit: string; onDone: (m: string) => void }) {
  const [opt, setOpt] = useState(0);
  const [changes, setChanges] = useState<Change[]>(() => JSON.parse(JSON.stringify(p.options[0].changes)));
  const [off, setOff] = useState<Set<number>>(new Set());
  const [editing, setEditing] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [compare, setCompare] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const multi = p.options.length > 1;
  const toggleable = p.kind === 'block';
  const selected = changes.filter((_, i) => !off.has(i));

  const pickOption = (i: number) => {
    setOpt(i);
    setChanges(JSON.parse(JSON.stringify(p.options[i].changes)));
    setOff(new Set());
  };

  const preview = useMemo(() => {
    if (!compare) return null;
    try {
      return applyChanges(version, selected.filter((c) => c.type !== 'noop'), { now: Date.now(), nextNumber: 0, ex, unit });
    } catch {
      return null;
    }
  }, [compare, selected, version]);

  const visible = showAll ? changes : changes.slice(0, 8);
  const editable = (c: Change) => c.type === 'setWeight' || c.type === 'setReps' || c.type === 'swap' || c.type === 'setSets' || c.type === 'setWork';
  const canEdit = changes.some(editable);
  const isNoop = selected.every((c) => c.type === 'noop');

  return (
    <div className={`card proposal k-${p.kind}`}>
      <div className="row between" style={{ marginBottom: 4 }}>
        <span className="pill accent">{KIND_LABEL[p.kind] ?? p.kind}</span>
        <span className="tiny faint">
          {p.workouts.length && p.workouts.length < version.rotation.length ? `Workout ${p.workouts.join(', ')} · ` : ''}
          {fmtDate(p.createdAt, { month: 'short', day: 'numeric' })}
        </span>
      </div>
      <h2>{p.title}</h2>
      <div className="small muted" style={{ marginBottom: 10 }}>
        {p.reason}
      </div>

      {multi && (
        <div style={{ marginBottom: 8 }}>
          {p.options.map((o, i) => (
            <button key={i} className="change-line" style={{ width: '100%', textAlign: 'left' }} onClick={() => pickOption(i)}>
              <span className={`radio ${opt === i ? 'on' : ''}`} />
              <span className="grow">{o.label}</span>
            </button>
          ))}
        </div>
      )}

      {!(multi && changes.length === 1 && !editing) && !(changes.length === 1 && changes[0].type === 'noop') && (
        <div style={{ background: 'var(--surface-2)', borderRadius: 10, padding: '4px 12px', marginBottom: 10 }}>
          {visible.map((c, i) => {
            const locked = c.type === 'startBlock' || c.type === 'startDeload' || c.type === 'endDeload';
            return (
              <div key={i} className="change-line">
                {toggleable && (
                  <button
                    className={`cbox ${!off.has(i) ? 'on' : ''}`}
                    disabled={locked}
                    aria-label="Include this change"
                    style={locked ? { opacity: 0.5 } : undefined}
                    onClick={() => {
                      const n = new Set(off);
                      if (n.has(i)) n.delete(i);
                      else n.add(i);
                      setOff(n);
                    }}
                  >
                    {!off.has(i) && Icon.check}
                  </button>
                )}
                <div className="grow" style={off.has(i) ? { textDecoration: 'line-through', opacity: 0.5 } : undefined}>
                  {editing && editable(c) ? <ChangeEditor c={c} ex={ex} unit={unit} onChange={(nc) => setChanges(changes.map((x, j) => (j === i ? nc : x)))} /> : describeChange(c, ex, unit)}
                </div>
              </div>
            );
          })}
          {changes.length > 8 && (
            <button className="btn ghost sm block" onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Show fewer' : `Show all ${changes.length} changes`}
            </button>
          )}
        </div>
      )}

      {(p.kind === 'block' || p.kind === 'schedule' || p.kind === 'deload') && (
        <button className="btn ghost sm" style={{ marginBottom: 8 }} onClick={() => setCompare(!compare)}>
          {compare ? 'Hide comparison' : 'Compare side by side'}
        </button>
      )}
      {compare && preview && <Compare before={version} after={preview} ex={ex} unit={unit} />}

      <div className="btn-row">
        <button
          className="btn primary"
          onClick={async () => {
            await acceptProposal(p.id!, selected);
            onDone(isNoop ? 'Got it — no changes made' : 'Program updated. Saved as a new version.');
          }}
        >
          {isNoop ? 'OK' : toggleable && off.size ? `Accept ${selected.length - 1} changes` : 'Accept'}
        </button>
        {canEdit && (
          <button className="btn" onClick={() => setEditing(!editing)}>
            {editing ? 'Done editing' : 'Edit'}
          </button>
        )}
      </div>
      <div className="btn-row" style={{ marginTop: 8 }}>
        <button
          className="btn ghost sm"
          onClick={async () => {
            await snoozeProposal(p.id!);
            onDone('Snoozed — the coach will ask again next week');
          }}
        >
          Snooze 1 week
        </button>
        <button className="btn ghost sm danger" onClick={() => setRejecting(true)}>
          Reject
        </button>
      </div>

      <Sheet open={rejecting} onClose={() => setRejecting(false)} title="Why not?">
        <p className="small muted" style={{ marginTop: 0 }}>
          Optional. The coach won’t suggest this again for at least 4 weeks, and it learns from your reason.
        </p>
        <div className="list">
          {(
            [
              ['dislike', 'I don’t like the suggested exercise', 'Never suggest it again'],
              ['equipment', 'No equipment for it', 'Mark it unavailable'],
              ['injury', 'Injury / pain concern', ''],
              ['not now', 'Not right now', ''],
              ['other', 'Other', '']
            ] as [RejectReason, string, string][]
          )
            .filter(([r]) => (r === 'dislike' || r === 'equipment' ? changes.some((c) => c.type === 'swap' || c.type === 'addItem') : true))
            .map(([r, label, hint]) => (
              <button
                key={r}
                className="list-item"
                onClick={async () => {
                  await rejectProposal(p.id!, r);
                  setRejecting(false);
                  onDone('Rejected — the coach will remember');
                }}
              >
                <div className="grow">
                  <div>{label}</div>
                  {hint && <div className="tiny muted">{hint}</div>}
                </div>
              </button>
            ))}
        </div>
        <button
          className="btn block"
          onClick={async () => {
            await rejectProposal(p.id!);
            setRejecting(false);
            onDone('Rejected');
          }}
        >
          Just reject
        </button>
      </Sheet>
    </div>
  );
}

function ChangeEditor({ c, ex, unit, onChange }: { c: Change; ex: ExMap; unit: string; onChange: (c: Change) => void }) {
  if (c.type === 'setWeight') {
    return (
      <div className="row">
        <span className="grow">{ex[c.exerciseId]?.name}</span>
        <div style={{ width: 110 }}>
          <NumInput decimal className="input" unit={unit} value={c.to} onChange={(v) => onChange({ ...c, to: v ?? 0 })} />
        </div>
      </div>
    );
  }
  if (c.type === 'setReps') {
    return (
      <div>
        <div>{ex[c.exerciseId]?.name} reps</div>
        <div className="row" style={{ marginTop: 4 }}>
          <NumInput className="input" value={c.toMin} onChange={(v) => onChange({ ...c, toMin: v ?? c.toMin })} />
          <span>–</span>
          <NumInput className="input" value={c.toMax} onChange={(v) => onChange({ ...c, toMax: v ?? c.toMax })} />
        </div>
      </div>
    );
  }
  if (c.type === 'setSets' || c.type === 'setWork') {
    return (
      <div className="row">
        <span className="grow">
          {ex[c.exerciseId]?.name} {c.type === 'setSets' ? 'sets' : 'work sec'}
        </span>
        <div style={{ width: 90 }}>
          <NumInput className="input" value={c.to} onChange={(v) => onChange({ ...c, to: v ?? c.to })} />
        </div>
      </div>
    );
  }
  if (c.type === 'swap') {
    const opts = [c.to, ...(ex[c.from]?.alternatives ?? []).filter((id) => id !== c.to && ex[id] && !ex[id].disliked)];
    return (
      <div>
        <div className="tiny muted">Swap {ex[c.from]?.name} for</div>
        <select className="input" value={c.to} onChange={(e) => onChange({ ...c, to: e.target.value })}>
          {opts.map((id) => (
            <option key={id} value={id}>
              {ex[id]?.name}
            </option>
          ))}
        </select>
      </div>
    );
  }
  return <>{describeChange(c, ex, unit)}</>;
}

export function Compare({ before, after, ex, unit }: { before: ProgramVersion; after: ProgramVersion; ex: ExMap; unit: string }) {
  return (
    <div style={{ marginBottom: 12 }}>
      {after.rotation.map((wid) => {
        const wa = after.workouts.find((w) => w.id === wid)!;
        const wb = before.workouts.find((w) => w.id === wid);
        return (
          <div key={wid} style={{ marginBottom: 10 }}>
            <div className="small" style={{ fontWeight: 700, marginBottom: 4 }}>
              {wa.name}
            </div>
            <div className="compare">
              <div className="col">
                <div className="tiny faint" style={{ marginBottom: 4 }}>
                  NOW
                </div>
                {(wb?.items ?? []).map((it) => (
                  <div key={it.id} style={{ marginBottom: 6 }}>
                    <div className="w">{ex[it.exerciseId]?.name}</div>
                    <div className="muted">{targetLabel(it, ex[it.exerciseId], unit)}</div>
                  </div>
                ))}
                {!wb && <div className="muted">(new workout)</div>}
              </div>
              <div className="col">
                <div className="tiny faint" style={{ marginBottom: 4 }}>
                  PROPOSED
                </div>
                {wa.items.map((it) => {
                  const old = wb?.items.find((x) => x.id === it.id);
                  const swapped = !old || old.exerciseId !== it.exerciseId;
                  const tChanged = !old || targetLabel(old, ex[old.exerciseId], unit) !== targetLabel(it, ex[it.exerciseId], unit) || old.restSec !== it.restSec;
                  return (
                    <div key={it.id} style={{ marginBottom: 6 }}>
                      <div className={`w ${swapped ? 'changed' : ''}`}>{ex[it.exerciseId]?.name}</div>
                      <div className={tChanged ? 'changed' : 'muted'}>
                        {targetLabel(it, ex[it.exerciseId], unit)}
                        {old && old.restSec !== it.restSec ? ` · ${it.restSec}s rest` : ''}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

