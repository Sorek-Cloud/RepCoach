import { formatSets, lastEntry } from '../../domain/calc';
import { targetLabel } from '../../domain/program';
import type { TemplateItem } from '../../domain/types';
import { startSession } from '../../db/actions';
import { useActiveSession, useActiveVersion, useDoneSessions, useExMap, useSettings } from '../hooks';
import { navigate } from '../router';
import { Header, Icon } from '../components/ui';
import { unlockAudio } from '../audio';

/** Group consecutive superset items together. */
export function groupItems<T extends { supersetGroup?: string }>(items: T[]): T[][] {
  const out: T[][] = [];
  for (const it of items) {
    const last = out[out.length - 1];
    if (it.supersetGroup && last && last[0].supersetGroup === it.supersetGroup) last.push(it);
    else out.push([it]);
  }
  return out;
}

export function Preview({ workoutId }: { workoutId: string }) {
  const version = useActiveVersion();
  const ex = useExMap();
  const sessions = useDoneSessions();
  const settings = useSettings();
  const active = useActiveSession();
  if (!version || !ex || !sessions) return null;
  const w = version.workouts.find((x) => x.id === workoutId);
  if (!w) return <Header title="Not found" onBack />;

  const row = (it: TemplateItem) => {
    const e = ex[it.exerciseId];
    const last = lastEntry(sessions, it.exerciseId);
    return (
      <div key={it.id} className="list-item" style={{ alignItems: 'flex-start' }}>
        <div className="grow">
          <div className="title">{e?.name ?? it.exerciseId}</div>
          <div className="small muted">
            {targetLabel(it, e, settings.unit)}
            {!it.supersetGroup || it.restSec ? `, ${it.restSec}s rest` : ''}
          </div>
          {last && <div className="tiny faint">Last: {formatSets(last, settings.unit)}</div>}
        </div>
      </div>
    );
  };

  const start = async () => {
    unlockAudio();
    if (active && active.workoutId !== workoutId && !confirm(`You have ${active.workoutName} in progress. Resume it instead?`)) return;
    await startSession(workoutId);
    navigate('workout');
  };

  return (
    <>
      <Header title={w.name} sub={`Workout ${w.id} · ${version.label}${version.deload ? ' · Deload' : ''}`} onBack />
      {groupItems(w.items).map((g, i) =>
        g.length > 1 ? (
          <div key={i} className="superset">
            <div className="superset-label">Superset of {g[0].sets} sets</div>
            <div className="list">{g.map(row)}</div>
            <div className="small muted" style={{ margin: '-4px 0 12px 4px' }}>
              Rest {g[g.length - 1].restSec}s, then repeat
            </div>
          </div>
        ) : (
          <div key={i} className="list">
            {row(g[0])}
          </div>
        )
      )}
      {settings.trainerEnabled && (
        <button className="btn block" style={{ marginTop: 4 }} onClick={() => navigate(`trainer/briefing/${w.id}`)}>
          {Icon.chat} Trainer briefing
        </button>
      )}
      <div className="sticky-cta">
        <button className="btn primary big" onClick={start}>
          {active?.workoutId === workoutId ? 'Resume workout' : 'Start now'}
        </button>
      </div>
    </>
  );
}
