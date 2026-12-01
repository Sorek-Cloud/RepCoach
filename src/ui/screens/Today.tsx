import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { DAY, formatNumber, sessionVolume, startOfDay, startOfWeek, streakWeeks } from '../../domain/calc';
import { nextWorkoutId } from '../../domain/program';
import { useActiveVersion, useDoneSessions, usePendingCount, useSettings } from '../hooks';
import { navigate } from '../router';
import { Icon, fmtDate } from '../components/ui';

export function checkInDue(checkInDay: number, lastCheckIn: number | undefined, now = Date.now()): boolean {
  const today = startOfDay(now);
  const diff = (new Date(today).getDay() - checkInDay + 7) % 7;
  const due = today - diff * DAY;
  return !lastCheckIn || lastCheckIn < due;
}

export function Today() {
  const version = useActiveVersion();
  const sessions = useDoneSessions();
  const settings = useSettings();
  const pending = usePendingCount();
  const lastCheckIn = useLiveQuery(async () => (await db.checkins.orderBy('date').last())?.date ?? 0, []);

  if (!version || !sessions) return null;
  const now = Date.now();
  const weekly = settings.scheduleMode === 'weekly';
  const scheduled = weekly ? settings.schedule[new Date().getDay()] : undefined;
  const nextId = weekly ? (scheduled && version.workouts.some((w) => w.id === scheduled) ? scheduled : null) : nextWorkoutId(version, sessions);
  const next = nextId ? version.workouts.find((w) => w.id === nextId) : undefined;
  const doneToday = sessions.some((s) => startOfDay(s.startedAt) === startOfDay(now));

  const week = sessions.filter((s) => s.startedAt >= startOfWeek(now));
  const weekVol = week.reduce((a, s) => a + sessionVolume(s), 0);
  const streak = streakWeeks(sessions, now);
  const showCheckIn = lastCheckIn !== undefined && checkInDue(settings.checkInDay, lastCheckIn || undefined, now);

  return (
    <>
      <div className="header">
        <div className="grow">
          <div className="sub">{fmtDate(now, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
          <h1>Today</h1>
        </div>
      </div>

      {version.deload && (
        <div className="card tight row" style={{ borderColor: 'var(--info)' }}>
          <span className="pill info">Deload week</span>
          <span className="small muted grow">Lighter weights, fewer sets. Recover and come back stronger.</span>
        </div>
      )}

      {pending > 0 && (
        <button className="card row" style={{ width: '100%', textAlign: 'left', borderColor: 'var(--accent)' }} onClick={() => navigate('coach')}>
          <span style={{ color: 'var(--accent)' }}>{Icon.coach}</span>
          <div className="grow">
            <div style={{ fontWeight: 700 }}>
              Coach has {pending} suggestion{pending > 1 ? 's' : ''} for you
            </div>
            <div className="small muted">Nothing changes until you approve it.</div>
          </div>
          <span className="chev">{Icon.chev}</span>
        </button>
      )}

      {showCheckIn && (
        <button className="card row" style={{ width: '100%', textAlign: 'left' }} onClick={() => navigate('checkin')}>
          <div className="grow">
            <div style={{ fontWeight: 700 }}>Weekly check-in</div>
            <div className="small muted">Five quick questions so the coach can adjust your plan.</div>
          </div>
          <span className="chev">{Icon.chev}</span>
        </button>
      )}

      <div className="hero">
        {next ? (
          <>
            <div className="eyebrow">{doneToday ? 'Up next' : weekly ? "Today's workout" : 'Next in rotation'} · Workout {next.id}</div>
            <h2>{next.name}</h2>
            <div className="muted small" style={{ marginBottom: 14 }}>
              {next.items.length} exercises · {version.label}
            </div>
            <button className="btn primary big block" onClick={() => navigate(`preview/${next.id}`)}>
              View &amp; start
            </button>
          </>
        ) : (
          <>
            <div className="eyebrow">Scheduled</div>
            <h2>Rest day</h2>
            <div className="muted small">Recovery is part of the plan. Want to train anyway? Pick a workout below.</div>
          </>
        )}
      </div>

      <div className="stats">
        <div className="stat">
          <div className="v">{week.length}</div>
          <div className="l">workouts this week</div>
        </div>
        <div className="stat">
          <div className="v">{streak}</div>
          <div className="l">week streak</div>
        </div>
        <div className="stat">
          <div className="v">{weekVol >= 10000 ? `${(weekVol / 1000).toFixed(1)}k` : formatNumber(weekVol)}</div>
          <div className="l">{settings.unit} lifted this week</div>
        </div>
      </div>

      <div className="section-title">All workouts</div>
      <div className="list">
        {version.rotation.map((id) => {
          const w = version.workouts.find((x) => x.id === id)!;
          const last = [...sessions].reverse().find((s) => s.workoutId === id);
          return (
            <button key={id} className="list-item" onClick={() => navigate(`preview/${id}`)}>
              <span className="pill" style={{ minWidth: 28, textAlign: 'center' }}>
                {id}
              </span>
              <div className="grow">
                <div className="title">{w.name}</div>
                <div className="small muted">{last ? `Last done ${fmtDate(last.startedAt)}` : 'Not done yet'}</div>
              </div>
              <span className="chev">{Icon.chev}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}
