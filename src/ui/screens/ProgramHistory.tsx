import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { rollbackToVersion } from '../../db/actions';
import { targetLabel } from '../../domain/program';
import { useActiveVersion, useExMap, useSettings } from '../hooks';
import { navigate } from '../router';
import { Header, Icon, fmtDate, useToast } from '../components/ui';

const SOURCE: Record<string, string> = { seed: 'Start', coach: 'Coach', manual: 'Manual edit', rollback: 'Rollback' };

export function ProgramHistory({ versionId }: { versionId?: number }) {
  const versions = useLiveQuery(() => db.versions.orderBy('number').reverse().toArray(), []);
  const active = useActiveVersion();
  const ex = useExMap();
  const settings = useSettings();
  const [toast, show] = useToast();
  if (!versions || !active || !ex) return null;

  if (versionId !== undefined) {
    const v = versions.find((x) => x.id === versionId);
    if (!v) return <Header title="Version not found" onBack />;
    const isActive = v.id === active.id;
    return (
      <>
        <Header title={`Version ${v.number}`} sub={`${v.label} · ${fmtDate(v.createdAt, { month: 'short', day: 'numeric', year: 'numeric' })}`} onBack />
        {isActive ? (
          <div className="card tight row">
            <span className="pill good">Current</span>
            <span className="small muted">This is the program you’re using now.</span>
          </div>
        ) : (
          <button
            className="btn primary block"
            style={{ marginBottom: 12 }}
            onClick={async () => {
              if (!confirm(`Roll back to version ${v.number}? Your current program is kept in history, so you can return to it any time.`)) return;
              await rollbackToVersion(v.id!);
              show(`Rolled back to version ${v.number}`);
              navigate('versions', true);
            }}
          >
            Roll back to this version
          </button>
        )}
        <div className="card small">
          <b>Changes in this version</b>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {v.changelog.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </div>
        {v.rotation.map((wid) => {
          const w = v.workouts.find((x) => x.id === wid)!;
          return (
            <div key={wid}>
              <div className="section-title">
                {w.id} · {w.name}
              </div>
              <div className="list">
                {w.items.map((it) => (
                  <div key={it.id} className="list-item">
                    <div className="grow">
                      <div className="title small">{ex[it.exerciseId]?.name}</div>
                      <div className="tiny muted">
                        {targetLabel(it, ex[it.exerciseId], settings.unit)} · {it.restSec}s rest
                        {it.supersetGroup ? ' · superset' : ''}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
        {toast}
      </>
    );
  }

  return (
    <>
      <Header title="Program history" sub={`${versions.length} versions`} onBack />
      <p className="small muted" style={{ marginTop: 0 }}>
        Every change you approve or make yourself is saved as a version. Tap one to view it or roll back.
      </p>
      <div className="card">
        {versions.map((v) => (
          <button key={v.id} className="timeline-item" style={{ display: 'block', width: '100%', textAlign: 'left', paddingBottom: 14 }} onClick={() => navigate(`versions/${v.id}`)}>
            <div className="row between">
              <div style={{ fontWeight: 700 }}>
                v{v.number} · {v.label}
              </div>
              <div className="row" style={{ gap: 6 }}>
                {v.id === active.id && <span className="pill good">Current</span>}
                <span className="pill">{SOURCE[v.source] ?? v.source}</span>
                <span className="chev">{Icon.chev}</span>
              </div>
            </div>
            <div className="tiny faint">{fmtDate(v.createdAt, { month: 'short', day: 'numeric', year: 'numeric' })}</div>
            <div className="small muted" style={{ marginTop: 2 }}>
              {v.changelog.slice(0, 3).join(' · ')}
              {v.changelog.length > 3 ? ` · +${v.changelog.length - 3} more` : ''}
            </div>
          </button>
        ))}
      </div>
      {toast}
    </>
  );
}
