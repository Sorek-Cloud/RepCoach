import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../../db/db';
import { weeklyMuscleSets } from '../../domain/coach';
import {
  WEEK,
  computeRecords,
  doneSets,
  e1rm,
  entryBestE1rm,
  entryReps,
  entryTopWeight,
  entryVolume,
  exerciseHistory,
  formatNumber,
  sessionVolume,
  startOfWeek,
  streakWeeks
} from '../../domain/calc';
import { MUSCLES } from '../../domain/types';
import { useActiveVersion, useDoneSessions, useExMap, useSettings } from '../hooks';
import { navigate } from '../router';
import { Empty, Header, Icon, Seg, Sheet, fmtDate } from '../components/ui';
import { ExerciseInfo } from '../components/ExerciseInfo';
import { LineChart } from '../components/LineChart';

export function Progress() {
  const sessions = useDoneSessions();
  const ex = useExMap();
  const settings = useSettings();
  const version = useActiveVersion();
  const [range, setRange] = useState<'week' | 'month'>('week');
  if (!sessions || !ex || !version) return null;
  const now = Date.now();

  const from = range === 'week' ? startOfWeek(now) : new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
  const inRange = sessions.filter((s) => s.startedAt >= from);
  const vol = inRange.reduce((a, s) => a + sessionVolume(s), 0);
  const time = inRange.reduce((a, s) => a + ((s.endedAt ?? s.startedAt) - s.startedAt), 0);

  // Weekly volume, last 12 weeks
  const weeks = Array.from({ length: 12 }, (_, i) => startOfWeek(now) - (11 - i) * WEEK);
  const weeklyVol = weeks.map((w) => ({ x: w, y: sessions.filter((s) => s.startedAt >= w && s.startedAt < w + WEEK).reduce((a, s) => a + sessionVolume(s), 0) }));

  const muscle = weeklyMuscleSets(sessions, ex, range === 'week' ? startOfWeek(now) : now - 28 * 86400000, now + 1);
  const divisor = range === 'week' ? 1 : 4;
  const maxM = Math.max(1, ...MUSCLES.map((m) => muscle[m] / divisor));

  // Exercises with history, current program first
  const programIds = new Set(version.workouts.flatMap((w) => w.items.map((i) => i.exerciseId)));
  const ids = [...new Set(sessions.flatMap((s) => s.entries.filter((e) => !e.skipped && doneSets(e).length).map((e) => e.exerciseId)))];
  ids.sort((a, b) => Number(programIds.has(b)) - Number(programIds.has(a)) || (ex[a]?.name ?? a).localeCompare(ex[b]?.name ?? b));

  return (
    <>
      <Header title="Progress" />
      <Seg
        value={range}
        onChange={setRange}
        options={[
          { value: 'week', label: 'This week' },
          { value: 'month', label: 'This month' }
        ]}
      />
      <div className="stats" style={{ marginTop: 12 }}>
        <div className="stat">
          <div className="v">{inRange.length}</div>
          <div className="l">workouts</div>
        </div>
        <div className="stat">
          <div className="v">{vol >= 10000 ? `${(vol / 1000).toFixed(1)}k` : formatNumber(vol)}</div>
          <div className="l">{settings.unit} volume</div>
        </div>
        <div className="stat">
          <div className="v">{(time / 3600000).toFixed(1)}h</div>
          <div className="l">trained</div>
        </div>
      </div>
      <div className="card tight row">
        <span style={{ fontSize: 22 }}>🔥</span>
        <span className="grow">
          <b>{streakWeeks(sessions, now)}-week streak</b>
          <span className="small muted"> · {sessions.length} workouts all time</span>
        </span>
      </div>

      <div className="card">
        <h2>Weekly volume</h2>
        <div className="small muted" style={{ marginBottom: 6 }}>
          Total {settings.unit} lifted per week, last 12 weeks
        </div>
        <LineChart points={weeklyVol} format={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(Math.round(v)))} />
      </div>

      <div className="card">
        <h2>Sets per muscle group</h2>
        <div className="small muted" style={{ marginBottom: 8 }}>
          {range === 'week' ? 'This week' : 'Weekly average, last 4 weeks'} · secondary muscles count as half
        </div>
        {MUSCLES.map((m) => {
          const v = muscle[m] / divisor;
          return (
            <div key={m} className="bar-row">
              <span style={{ textTransform: 'capitalize' }}>{m}</span>
              <div className="bar-track">
                <div className="bar-fill" style={{ width: `${(v / maxM) * 100}%` }} />
              </div>
              <span className="small muted" style={{ textAlign: 'right' }}>
                {v.toFixed(v % 1 ? 1 : 0)}
              </span>
            </div>
          );
        })}
      </div>

      <div className="section-title">Exercises &amp; personal records</div>
      {ids.length === 0 ? (
        <Empty>Log a workout to see your records here.</Empty>
      ) : (
        <div className="list">
          {ids.map((id) => {
            const r = computeRecords(sessions, id);
            const e = ex[id];
            return (
              <button key={id} className="list-item" onClick={() => navigate(`exercise/${id}`)}>
                <div className="grow">
                  <div className="title">{e?.name ?? id}</div>
                  <div className="small muted">
                    {e?.type === 'weight' ? `Best ${r.heaviest} ${settings.unit} · e1RM ${Math.round(r.bestE1rm)}` : e?.type === 'bodyweight' ? `Best ${r.mostReps} reps` : 'Conditioning'}
                  </div>
                </div>
                {!programIds.has(id) && <span className="pill">past</span>}
                <span className="chev">{Icon.chev}</span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}

export function ExerciseDetail({ id }: { id: string }) {
  const sessions = useDoneSessions();
  const ex = useExMap();
  const settings = useSettings();
  const versions = useLiveQuery(() => db.versions.toArray(), []);
  const [metric, setMetric] = useState<'e1rm' | 'top' | 'volume' | 'reps'>('e1rm');
  const [guide, setGuide] = useState(false);
  if (!sessions || !ex || !versions) return null;
  const e = ex[id];
  const hist = exerciseHistory(sessions, id);
  const r = computeRecords(sessions, id);
  const isWeight = e?.type === 'weight';
  const m = isWeight ? metric : 'reps';
  const points = hist.map(({ session, entry }) => ({
    x: session.startedAt,
    y: m === 'e1rm' ? entryBestE1rm(entry) : m === 'top' ? entryTopWeight(entry) : m === 'volume' ? entryVolume(entry) : entryReps(entry)
  }));
  // Mark program versions that touched this exercise
  const markers = versions
    .filter((v) => v.number > 1 && v.changelog.some((c) => e && c.includes(e.name)))
    .map((v) => ({ x: v.createdAt, label: v.changelog[0] }));
  // Related variations
  const related = (e?.alternatives ?? []).filter((a) => sessions.some((s) => s.entries.some((x) => x.exerciseId === a && doneSets(x).length)));

  return (
    <>
      <Header title={e?.name ?? id} sub={e ? `${e.primary.join(', ')} · ${e.equipment.join(', ')}` : ''} onBack />
      {e && (
        <button className="btn sm" style={{ marginBottom: 12 }} onClick={() => setGuide(true)}>
          {Icon.info} Muscles & demo
        </button>
      )}
      <Sheet open={guide} onClose={() => setGuide(false)} title={e?.name}>
        {e && <ExerciseInfo ex={e} />}
      </Sheet>
      {isWeight ? (
        <div className="stats">
          <div className="stat">
            <div className="v">{r.heaviest}</div>
            <div className="l">heaviest ({settings.unit})</div>
          </div>
          <div className="stat">
            <div className="v">{Math.round(r.bestE1rm)}</div>
            <div className="l">best est. 1RM</div>
          </div>
          <div className="stat">
            <div className="v">{formatNumber(r.bestSessionVolume)}</div>
            <div className="l">best session vol.</div>
          </div>
        </div>
      ) : (
        <div className="stats">
          <div className="stat">
            <div className="v">{r.mostReps}</div>
            <div className="l">most reps (set)</div>
          </div>
          <div className="stat">
            <div className="v">{hist.length}</div>
            <div className="l">sessions</div>
          </div>
          <div className="stat">
            <div className="v">{hist.length ? Math.max(...hist.map((h) => entryReps(h.entry))) : 0}</div>
            <div className="l">most reps (session)</div>
          </div>
        </div>
      )}
      {isWeight && (
        <Seg
          value={metric}
          onChange={setMetric}
          options={[
            { value: 'e1rm', label: 'Est. 1RM' },
            { value: 'top', label: 'Top weight' },
            { value: 'volume', label: 'Volume' }
          ]}
        />
      )}
      <div className="card" style={{ marginTop: 12 }}>
        <LineChart points={points} markers={markers} />
      </div>

      {isWeight && Object.keys(r.repsAtWeight).length > 0 && (
        <div className="card">
          <h2>Most reps at each weight</h2>
          <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
            {Object.entries(r.repsAtWeight)
              .sort((a, b) => Number(b[0]) - Number(a[0]))
              .slice(0, 12)
              .map(([w, reps]) => (
                <span key={w} className="chip">
                  {w} × {reps}
                </span>
              ))}
          </div>
        </div>
      )}

      {related.length > 0 && (
        <div className="card small">
          <b>Related variations you’ve done:</b>{' '}
          {related.map((a, i) => (
            <span key={a}>
              {i > 0 && ', '}
              <button style={{ color: 'var(--accent)' }} onClick={() => navigate(`exercise/${a}`)}>
                {ex[a]?.name}
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="section-title">History</div>
      {hist.length === 0 ? (
        <Empty>No sessions logged yet.</Empty>
      ) : (
        <div className="list">
          {[...hist].reverse().map(({ session, entry }) => (
            <button key={session.id + entry.key} className="list-item" onClick={() => navigate(`session/${session.id}`)}>
              <div className="grow">
                <div className="small" style={{ fontWeight: 600 }}>
                  {fmtDate(session.startedAt)}
                </div>
                <div className="small muted">
                  {doneSets(entry)
                    .map((s) => (s.durationSec && !s.reps ? `${s.durationSec}s` : s.weight ? `${s.weight}×${s.reps}` : `${s.reps}`))
                    .join(', ')}
                </div>
              </div>
              {isWeight && <span className="tiny faint">e1RM {Math.round(Math.max(...doneSets(entry).map((s) => e1rm(s.weight ?? 0, s.reps ?? 0))))}</span>}
              {entry.sets.some((s) => s.pr?.length) && <span>🏆</span>}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
