import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../../db/db';
import { doneSets, formatDuration, formatNumber, sessionVolume, startOfDay } from '../../domain/calc';
import type { Session } from '../../domain/types';
import { useDoneSessions, useExMap, useSettings } from '../hooks';
import { back, navigate } from '../router';
import { Empty, Header, Icon, NumInput, fmtDate, fmtTime } from '../components/ui';

export function History() {
  const sessions = useDoneSessions();
  const settings = useSettings();
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  });
  if (!sessions) return null;
  const m = new Date(month);
  const first = new Date(m.getFullYear(), m.getMonth(), 1);
  const startPad = (first.getDay() + 6) % 7; // Monday first
  const daysInMonth = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  const byDay = new Map<number, Session[]>();
  sessions.forEach((s) => {
    const k = startOfDay(s.startedAt);
    byDay.set(k, [...(byDay.get(k) ?? []), s]);
  });
  const today = startOfDay(Date.now());
  const cells: { t: number; other: boolean }[] = [];
  for (let i = 0; i < startPad; i++) cells.push({ t: new Date(m.getFullYear(), m.getMonth(), i - startPad + 1).getTime(), other: true });
  for (let d = 1; d <= daysInMonth; d++) cells.push({ t: new Date(m.getFullYear(), m.getMonth(), d).getTime(), other: false });
  while (cells.length % 7) cells.push({ t: new Date(m.getFullYear(), m.getMonth() + 1, cells.length - startPad - daysInMonth + 1).getTime(), other: true });

  const inMonth = sessions.filter((s) => s.startedAt >= first.getTime() && s.startedAt < new Date(m.getFullYear(), m.getMonth() + 1, 1).getTime()).reverse();
  const monthVol = inMonth.reduce((a, s) => a + sessionVolume(s), 0);
  const monthTime = inMonth.reduce((a, s) => a + ((s.endedAt ?? s.startedAt) - s.startedAt), 0);

  return (
    <>
      <Header title="History" />
      <div className="card">
        <div className="row between" style={{ marginBottom: 8 }}>
          <button className="icon-btn" aria-label="Previous month" onClick={() => setMonth(new Date(m.getFullYear(), m.getMonth() - 1, 1).getTime())}>
            {Icon.back}
          </button>
          <div style={{ fontWeight: 700 }}>{m.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</div>
          <button className="icon-btn" aria-label="Next month" style={{ transform: 'scaleX(-1)' }} onClick={() => setMonth(new Date(m.getFullYear(), m.getMonth() + 1, 1).getTime())}>
            {Icon.back}
          </button>
        </div>
        <div className="cal">
          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
            <div key={i} className="dow">
              {d}
            </div>
          ))}
          {cells.map((c, i) => {
            const has = byDay.get(c.t);
            return (
              <button
                key={i}
                className={`day ${has ? 'has' : ''} ${c.t === today ? 'today' : ''} ${c.other ? 'other' : ''}`}
                onClick={() => has && navigate(`session/${has[0].id}`)}
                aria-label={new Date(c.t).toDateString()}
              >
                {new Date(c.t).getDate()}
              </button>
            );
          })}
        </div>
      </div>
      <div className="stats">
        <div className="stat">
          <div className="v">{inMonth.length}</div>
          <div className="l">workouts</div>
        </div>
        <div className="stat">
          <div className="v">{monthVol >= 10000 ? `${Math.round(monthVol / 1000)}k` : formatNumber(monthVol)}</div>
          <div className="l">{settings.unit} volume</div>
        </div>
        <div className="stat">
          <div className="v">{Math.round(monthTime / 3600000)}h</div>
          <div className="l">trained</div>
        </div>
      </div>
      {inMonth.length === 0 ? (
        <Empty>No workouts this month.</Empty>
      ) : (
        <div className="list">
          {inMonth.map((s) => (
            <button key={s.id} className="list-item" onClick={() => navigate(`session/${s.id}`)}>
              <div className="grow">
                <div className="title">{s.workoutName}</div>
                <div className="small muted">
                  {fmtDate(s.startedAt)} · {formatDuration((s.endedAt ?? s.startedAt) - s.startedAt)} · {formatNumber(sessionVolume(s))} {settings.unit}
                </div>
              </div>
              {s.entries.some((e) => e.sets.some((x) => x.pr?.length)) && <span className="pill accent">PR</span>}
              {s.deload && <span className="pill info">deload</span>}
              <span className="chev">{Icon.chev}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

export function SessionDetail({ id }: { id: number }) {
  const session = useLiveQuery(() => db.sessions.get(id), [id]);
  const ex = useExMap();
  const settings = useSettings();
  const [edit, setEdit] = useState<Session | null>(null);
  if (session === undefined || !ex) return null;
  if (!session) return <Header title="Workout not found" onBack />;
  const s = edit ?? session;

  return (
    <>
      <Header
        title={s.workoutName}
        sub={`${fmtDate(s.startedAt, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })} · ${fmtTime(s.startedAt)}`}
        onBack
        right={
          edit ? (
            <button
              className="btn primary sm"
              onClick={async () => {
                await db.sessions.put(edit);
                setEdit(null);
              }}
            >
              Save
            </button>
          ) : (
            <button className="btn sm" onClick={() => setEdit(JSON.parse(JSON.stringify(session)))}>
              Edit
            </button>
          )
        }
      />
      <div className="stats">
        <div className="stat">
          <div className="v">{formatDuration((s.endedAt ?? s.startedAt) - s.startedAt)}</div>
          <div className="l">duration</div>
        </div>
        <div className="stat">
          <div className="v">{formatNumber(sessionVolume(s))}</div>
          <div className="l">{settings.unit} volume</div>
        </div>
        <div className="stat">
          <div className="v">{s.rpe ?? '—'}</div>
          <div className="l">effort / 10</div>
        </div>
      </div>
      {s.notes && <div className="card small">📝 {s.notes}</div>}
      {s.entries.map((e, ei) => (
        <div key={e.key} className="card tight">
          <div className="row between">
            <button className="title" style={{ fontWeight: 700, textAlign: 'left' }} onClick={() => !edit && navigate(`exercise/${e.exerciseId}`)}>
              {ex[e.exerciseId]?.name ?? e.exerciseId}
            </button>
            <div className="row" style={{ gap: 4 }}>
              {e.pain && <span className="pill bad">pain</span>}
              {e.skipped && <span className="pill">skipped</span>}
            </div>
          </div>
          {e.notes && <div className="small muted">📝 {e.notes}</div>}
          {!e.skipped &&
            (edit ? (
              e.sets.map((set, si) => (
                <div key={si} className="set-row" style={{ padding: '4px 0' }}>
                  <span className="set-num">{si + 1}</span>
                  <NumInput
                    decimal
                    value={set.weight}
                    placeholder="—"
                    onChange={(v) => {
                      const n = JSON.parse(JSON.stringify(edit));
                      n.entries[ei].sets[si].weight = v;
                      setEdit(n);
                    }}
                  />
                  <span className="x">×</span>
                  <NumInput
                    value={set.reps}
                    placeholder="—"
                    onChange={(v) => {
                      const n = JSON.parse(JSON.stringify(edit));
                      n.entries[ei].sets[si].reps = v;
                      setEdit(n);
                    }}
                  />
                  <button
                    className={`check ${set.done ? 'on' : ''}`}
                    onClick={() => {
                      const n = JSON.parse(JSON.stringify(edit));
                      n.entries[ei].sets[si].done = !set.done;
                      setEdit(n);
                    }}
                  >
                    {Icon.check}
                  </button>
                </div>
              ))
            ) : (
              <div className="small" style={{ marginTop: 4 }}>
                {doneSets(e).map((set, si) => (
                  <div key={si} className="row between" style={{ padding: '3px 0' }}>
                    <span className="muted">Set {si + 1}</span>
                    <span>
                      {set.pr?.length ? '🏆 ' : ''}
                      {set.durationSec && !set.reps ? `${set.durationSec}s` : `${set.weight ? `${set.weight} ${settings.unit} × ` : ''}${set.reps ?? 0} reps`}
                    </span>
                  </div>
                ))}
                {(e.sets[0]?.distance || e.sets[0]?.calories) && (
                  <div className="muted">
                    {e.sets[0].distance ? `${e.sets[0].distance} mi ` : ''}
                    {e.sets[0].calories ? `${e.sets[0].calories} cal` : ''}
                  </div>
                )}
              </div>
            ))}
        </div>
      ))}
      {!edit && (
        <button
          className="btn danger block"
          style={{ marginTop: 12 }}
          onClick={async () => {
            if (!confirm('Delete this workout from your history?')) return;
            await db.sessions.delete(id);
            back('history');
          }}
        >
          Delete workout
        </button>
      )}
    </>
  );
}
