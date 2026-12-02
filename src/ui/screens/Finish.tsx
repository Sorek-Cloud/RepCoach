import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../../db/db';
import { finishSession } from '../../db/actions';
import { doneSets, formatDuration, formatNumber, sessionVolume } from '../../domain/calc';
import type { Proposal } from '../../domain/types';
import { useDoneSessions, useExMap, useSettings } from '../hooks';
import { navigate } from '../router';
import { Header, Icon } from '../components/ui';

export function Finish({ sessionId }: { sessionId: number }) {
  const session = useLiveQuery(() => db.sessions.get(sessionId), [sessionId]);
  const history = useDoneSessions();
  const ex = useExMap();
  const settings = useSettings();
  const [rpe, setRpe] = useState<number | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ prs: number; proposals: Proposal[] } | null>(null);
  if (!session || !history || !ex) return null;

  const done = session.status === 'done';
  const end = session.endedAt ?? Date.now();
  const vol = sessionVolume(session);
  const sets = session.entries.reduce((a, e) => a + (e.skipped ? 0 : doneSets(e).length), 0);
  const reps = session.entries.reduce((a, e) => a + (e.skipped ? 0 : doneSets(e).reduce((b, s) => b + (s.reps ?? 0), 0)), 0);
  const prev = [...history].reverse().find((s) => s.workoutId === session.workoutId && s.id !== session.id && s.startedAt < session.startedAt);
  const prevVol = prev ? sessionVolume(prev) : 0;
  const prevDur = prev?.endedAt ? prev.endedAt - prev.startedAt : 0;
  const prList = session.entries.flatMap((e) => e.sets.filter((s) => s.pr?.length).map((s) => ({ name: ex[e.exerciseId]?.name, s })));

  const save = async () => {
    setSaving(true);
    const r = await finishSession(sessionId, rpe);
    setResult(r);
    setSaving(false);
  };

  const delta = (a: number, b: number, fmt: (n: number) => string) => {
    if (!b) return null;
    const d = a - b;
    const pct = Math.round((d / b) * 100);
    return (
      <span className={`pill ${d >= 0 ? 'good' : 'bad'}`} style={{ marginLeft: 6 }}>
        {d >= 0 ? '+' : '−'}
        {fmt(Math.abs(d))} ({pct >= 0 ? '+' : ''}
        {pct}%)
      </span>
    );
  };

  return (
    <>
      <Header title={done ? 'Workout complete' : 'Finish workout'} sub={session.workoutName} />
      <div className="stats">
        <div className="stat">
          <div className="v">{formatDuration(end - session.startedAt)}</div>
          <div className="l">duration</div>
        </div>
        <div className="stat">
          <div className="v">{formatNumber(vol)}</div>
          <div className="l">{settings.unit} volume</div>
        </div>
        <div className="stat">
          <div className="v">
            {sets}
            <span className="small muted"> / {reps}</span>
          </div>
          <div className="l">sets / reps</div>
        </div>
      </div>

      {prev && (
        <div className="card">
          <h2>Vs. last {session.workoutName}</h2>
          <div className="small muted" style={{ marginBottom: 6 }}>
            {new Date(prev.startedAt).toLocaleDateString()}
          </div>
          <div className="row between small">
            <span>Volume</span>
            <span>
              {formatNumber(vol)} {settings.unit}
              {delta(vol, prevVol, (n) => formatNumber(n))}
            </span>
          </div>
          {prevDur > 0 && (
            <div className="row between small" style={{ marginTop: 6 }}>
              <span>Duration</span>
              <span>{formatDuration(end - session.startedAt)}</span>
            </div>
          )}
        </div>
      )}

      {(done ? prList.length > 0 : false) && (
        <div className="card" style={{ borderColor: 'var(--accent)' }}>
          <h2>🏆 {prList.length} personal record{prList.length > 1 ? 's' : ''}</h2>
          {prList.map((p, i) => (
            <div key={i} className="small" style={{ marginTop: 6 }}>
              <b>{p.name}</b> — {p.s.weight ? `${p.s.weight} ${settings.unit} × ` : ''}
              {p.s.reps}: <span className="muted">{p.s.pr!.join(', ')}</span>
            </div>
          ))}
        </div>
      )}

      {!done && (
        <div className="card">
          <h2>How hard was it?</h2>
          <div className="small muted" style={{ marginBottom: 10 }}>
            Effort rating (RPE) 1–10. The coach uses this to spot when you need a deload.
          </div>
          <div className="row wrap" style={{ gap: 6 }}>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <button key={n} className={`chip ${rpe === n ? 'on' : ''}`} style={{ minWidth: 44, justifyContent: 'center' }} onClick={() => setRpe(n)}>
                {n}
              </button>
            ))}
          </div>
          <div className="tiny faint" style={{ marginTop: 8 }}>
            1–4 easy · 5–7 solid · 8–9 hard · 10 all-out
          </div>
        </div>
      )}

      {done && result && result.proposals.length > 0 && (
        <button className="card row" style={{ width: '100%', textAlign: 'left', borderColor: 'var(--accent)' }} onClick={() => navigate('coach')}>
          <span style={{ color: 'var(--accent)' }}>{Icon.coach}</span>
          <div className="grow">
            <div style={{ fontWeight: 700 }}>
              The coach has {result.proposals.length} new suggestion{result.proposals.length > 1 ? 's' : ''}
            </div>
            <div className="small muted">{result.proposals.map((p) => p.title).slice(0, 3).join(' · ')}</div>
          </div>
          <span className="chev">{Icon.chev}</span>
        </button>
      )}

      {done && session.rpe && <div className="small muted">Effort: {session.rpe}/10</div>}

      {done && settings.trainerEnabled && (
        <button className="btn block" style={{ marginTop: 12 }} onClick={() => navigate(`trainer/recap/${session.id}`)}>
          {Icon.chat} Get a trainer recap
        </button>
      )}

      <div className="sticky-cta">
        {done ? (
          <button className="btn primary big" onClick={() => navigate('today', true)}>
            Done
          </button>
        ) : (
          <button className="btn primary big" disabled={saving} onClick={save}>
            {saving ? 'Saving…' : 'Save workout'}
          </button>
        )}
      </div>
      {!done && (
        <button className="btn ghost block" style={{ marginTop: 8 }} onClick={() => navigate('workout')}>
          Back to workout
        </button>
      )}
    </>
  );
}
