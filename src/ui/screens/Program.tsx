import { useEffect, useState } from 'react';
import { db } from '../../db/db';
import { saveManualEdit } from '../../db/actions';
import { cloneWorkouts, targetLabel, uid } from '../../domain/program';
import type { TemplateItem, WorkoutTemplate } from '../../domain/types';
import { useActiveVersion, useExMap, useSettings } from '../hooks';
import { back, navigate } from '../router';
import { Header, Icon, NumInput, Seg, Sheet, Toggle, useToast } from '../components/ui';
import { ExercisePicker } from './Workout';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function Program() {
  const version = useActiveVersion();
  const ex = useExMap();
  const settings = useSettings();
  const [toast, show] = useToast();
  if (!version || !ex) return null;

  const move = async (i: number, dir: number) => {
    const r = [...version.rotation];
    const j = i + dir;
    if (j < 0 || j >= r.length) return;
    [r[i], r[j]] = [r[j], r[i]];
    await saveManualEdit(cloneWorkouts(version.workouts), r);
    show('Rotation updated');
  };

  return (
    <>
      <Header title="Program" sub={`${version.label} · version ${version.number}`} onBack />
      <div className="btn-row" style={{ marginBottom: 12 }}>
        <button className="btn sm" onClick={() => navigate('versions')}>
          Program history
        </button>
        <button className="btn sm" onClick={() => navigate('library')}>
          Exercise library
        </button>
      </div>

      <div className="section-title">Workouts (in rotation order)</div>
      <div className="list">
        {version.rotation.map((id, i) => {
          const w = version.workouts.find((x) => x.id === id)!;
          return (
            <div key={id} className="list-item">
              <span className="pill">{id}</span>
              <button className="grow" style={{ textAlign: 'left' }} onClick={() => navigate(`program/edit/${id}`)}>
                <div className="title">{w.name}</div>
                <div className="tiny muted ellipsis">{w.items.map((it) => ex[it.exerciseId]?.name).join(' · ')}</div>
              </button>
              <button className="icon-btn" aria-label="Move up" onClick={() => move(i, -1)} style={{ transform: 'rotate(90deg)' }}>
                {Icon.back}
              </button>
              <button className="icon-btn" aria-label="Move down" onClick={() => move(i, 1)} style={{ transform: 'rotate(-90deg)' }}>
                {Icon.back}
              </button>
            </div>
          );
        })}
      </div>
      <button
        className="btn block"
        onClick={async () => {
          const ids = new Set(version.workouts.map((w) => w.id));
          let id = 'E';
          for (const c of 'EFGHIJKLMNOPQRSTUVWXYZ') if (!ids.has(c)) { id = c; break; }
          const w: WorkoutTemplate = { id, name: 'New workout', items: [] };
          await saveManualEdit([...cloneWorkouts(version.workouts), w], [...version.rotation, id]);
          navigate(`program/edit/${id}`);
        }}
      >
        {Icon.plus} New workout
      </button>

      <div className="section-title">Schedule</div>
      <div className="card">
        <Seg
          value={settings.scheduleMode}
          onChange={(v) => db.settings.update('main', { scheduleMode: v })}
          options={[
            { value: 'rotation', label: 'Follow rotation' },
            { value: 'weekly', label: 'Fixed days' }
          ]}
        />
        <div className="small muted" style={{ marginTop: 8 }}>
          {settings.scheduleMode === 'rotation' ? 'Today shows the next workout after the last one you finished.' : 'Assign a workout to each day of the week.'}
        </div>
        {settings.scheduleMode === 'weekly' &&
          [1, 2, 3, 4, 5, 6, 0].map((d) => (
            <div key={d} className="row" style={{ marginTop: 8 }}>
              <span style={{ width: 44, fontWeight: 600 }}>{DAYS[d]}</span>
              <select
                className="input"
                value={settings.schedule[d] ?? ''}
                onChange={(e) => db.settings.update('main', { schedule: { ...settings.schedule, [d]: e.target.value || null } })}
              >
                <option value="">Rest</option>
                {version.rotation.map((id) => (
                  <option key={id} value={id}>
                    {id} · {version.workouts.find((w) => w.id === id)?.name}
                  </option>
                ))}
              </select>
            </div>
          ))}
      </div>
      {toast}
    </>
  );
}

export function WorkoutEditor({ workoutId }: { workoutId: string }) {
  const version = useActiveVersion();
  const ex = useExMap();
  const settings = useSettings();
  const [w, setW] = useState<WorkoutTemplate | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [picker, setPicker] = useState<{ mode: 'add' } | { mode: 'swap'; itemId: string } | null>(null);
  const [toast, show] = useToast();

  useEffect(() => {
    if (version && !w) {
      const found = version.workouts.find((x) => x.id === workoutId);
      if (found) setW(JSON.parse(JSON.stringify(found)));
    }
  }, [version, workoutId]);

  if (!version || !ex || !w) return null;
  const item = w.items.find((i) => i.id === editing);
  const setItem = (id: string, patch: Partial<TemplateItem>) => setW({ ...w, items: w.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });

  const save = async () => {
    const workouts = version.workouts.map((x) => (x.id === w.id ? w : x));
    const changed = await saveManualEdit(workouts, version.rotation);
    show(changed ? 'Saved as a new program version' : 'No changes');
    if (changed) setTimeout(() => back('program'), 600);
  };

  const moveItem = (i: number, dir: number) => {
    const items = [...w.items];
    const j = i + dir;
    if (j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j], items[i]];
    setW({ ...w, items });
  };

  return (
    <>
      <Header
        title="Edit workout"
        sub={`Workout ${w.id}`}
        onBack
        right={
          <button className="btn primary sm" onClick={save}>
            Save
          </button>
        }
      />
      <label className="field">
        <span>Name</span>
        <input className="input" value={w.name} onChange={(e) => setW({ ...w, name: e.target.value })} />
      </label>
      <div className="list">
        {w.items.map((it, i) => (
          <div key={it.id} className="list-item" style={it.supersetGroup ? { borderLeft: '4px solid var(--info)' } : undefined}>
            <button className="grow" style={{ textAlign: 'left' }} onClick={() => setEditing(it.id)}>
              <div className="title small">{ex[it.exerciseId]?.name}</div>
              <div className="tiny muted">
                {targetLabel(it, ex[it.exerciseId], settings.unit)} · {it.restSec}s rest{it.supersetGroup ? ' · superset' : ''}
              </div>
            </button>
            <button className="icon-btn" aria-label="Move up" onClick={() => moveItem(i, -1)} style={{ transform: 'rotate(90deg)' }}>
              {Icon.back}
            </button>
            <button className="icon-btn" aria-label="Move down" onClick={() => moveItem(i, 1)} style={{ transform: 'rotate(-90deg)' }}>
              {Icon.back}
            </button>
          </div>
        ))}
      </div>
      <button className="btn block" onClick={() => setPicker({ mode: 'add' })}>
        {Icon.plus} Add exercise
      </button>
      {version.rotation.length > 1 && (
        <button
          className="btn danger block ghost"
          style={{ marginTop: 16 }}
          onClick={async () => {
            if (!confirm(`Delete ${w.name}? It stays in your program history.`)) return;
            await saveManualEdit(
              version.workouts.filter((x) => x.id !== w.id),
              version.rotation.filter((x) => x !== w.id)
            );
            navigate('program', true);
          }}
        >
          Delete workout
        </button>
      )}

      <Sheet open={!!item} onClose={() => setEditing(null)} title={item ? ex[item.exerciseId]?.name : ''}>
        {item && (
          <>
            {item.workSec !== undefined || ex[item.exerciseId]?.type === 'interval' ? (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                <label className="field">
                  <span>Rounds</span>
                  <NumInput className="input" value={item.sets} onChange={(v) => setItem(item.id, { sets: v ?? 1 })} />
                </label>
                <label className="field">
                  <span>Work (s)</span>
                  <NumInput className="input" value={item.workSec} onChange={(v) => setItem(item.id, { workSec: v ?? 30 })} />
                </label>
                <label className="field">
                  <span>Off (s)</span>
                  <NumInput className="input" value={item.offSec} onChange={(v) => setItem(item.id, { offSec: v ?? 30 })} />
                </label>
              </div>
            ) : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                  <label className="field">
                    <span>Sets</span>
                    <NumInput className="input" value={item.sets} onChange={(v) => setItem(item.id, { sets: v ?? 1 })} />
                  </label>
                  <label className="field">
                    <span>Reps min</span>
                    <NumInput className="input" value={item.repMin} onChange={(v) => setItem(item.id, { repMin: v, toFailure: false })} />
                  </label>
                  <label className="field">
                    <span>Reps max</span>
                    <NumInput className="input" value={item.repMax} onChange={(v) => setItem(item.id, { repMax: v, toFailure: false })} />
                  </label>
                </div>
                <div className="row between" style={{ marginBottom: 14 }}>
                  <span>To failure (no rep target)</span>
                  <Toggle on={!!item.toFailure} onChange={(v) => setItem(item.id, { toFailure: v })} />
                </div>
                <div className="row between" style={{ marginBottom: 14 }}>
                  <span>Reps are per leg / side</span>
                  <Toggle on={!!item.perSide} onChange={(v) => setItem(item.id, { perSide: v })} />
                </div>
                <label className="field">
                  <span>Target weight ({settings.unit}) · optional</span>
                  <NumInput decimal className="input" value={item.targetWeight} onChange={(v) => setItem(item.id, { targetWeight: v })} />
                </label>
              </>
            )}
            <label className="field">
              <span>Rest after each set (s)</span>
              <NumInput className="input" value={item.restSec} onChange={(v) => setItem(item.id, { restSec: v ?? 0 })} />
            </label>
            {(() => {
              const idx = w.items.findIndex((x) => x.id === item.id);
              const nextIt = w.items[idx + 1];
              const linked = !!item.supersetGroup && nextIt?.supersetGroup === item.supersetGroup;
              if (!nextIt || item.workSec || nextIt.workSec) return null;
              return (
                <div className="row between" style={{ marginBottom: 14 }}>
                  <span className="small">Superset with next ({ex[nextIt.exerciseId]?.name})</span>
                  <Toggle
                    on={linked}
                    onChange={(v) => {
                      const g = item.supersetGroup ?? nextIt.supersetGroup ?? uid('S');
                      setW({
                        ...w,
                        items: w.items.map((x) =>
                          x.id === item.id ? { ...x, supersetGroup: v ? g : undefined, restSec: v ? 0 : settings.defaultRest } : x.id === nextIt.id ? { ...x, supersetGroup: v ? g : undefined, sets: v ? item.sets : x.sets } : x
                        )
                      });
                    }}
                  />
                </div>
              );
            })()}
            <label className="field">
              <span>Notes</span>
              <input className="input" value={item.notes ?? ''} onChange={(e) => setItem(item.id, { notes: e.target.value || undefined })} placeholder="e.g. seat at 4" />
            </label>
            <div className="btn-row">
              <button
                className="btn"
                onClick={() => {
                  setPicker({ mode: 'swap', itemId: item.id });
                  setEditing(null);
                }}
              >
                Swap exercise
              </button>
              <button
                className="btn danger"
                onClick={() => {
                  setW({ ...w, items: w.items.filter((x) => x.id !== item.id) });
                  setEditing(null);
                }}
              >
                Remove
              </button>
            </div>
            <button className="btn primary block" style={{ marginTop: 8 }} onClick={() => setEditing(null)}>
              Done
            </button>
          </>
        )}
      </Sheet>

      <ExercisePicker
        open={!!picker}
        title={picker?.mode === 'swap' ? 'Swap exercise' : 'Add exercise'}
        ex={ex}
        suggested={picker?.mode === 'swap' ? ex[w.items.find((i) => i.id === picker.itemId)?.exerciseId ?? '']?.alternatives ?? [] : []}
        onClose={() => setPicker(null)}
        onPick={(id) => {
          const e = ex[id];
          if (picker?.mode === 'swap') {
            setItem(picker.itemId, {
              exerciseId: id,
              perSide: e.perSide,
              targetWeight: undefined,
              ...(e.type === 'interval' ? { workSec: 30, offSec: 30 } : {})
            });
          } else {
            const it: TemplateItem =
              e.type === 'interval'
                ? { id: uid(), exerciseId: id, sets: 3, workSec: 30, offSec: 30, restSec: 30 }
                : { id: uid(), exerciseId: id, sets: 3, repMin: 10, repMax: 12, restSec: settings.defaultRest, perSide: e.perSide };
            setW({ ...w, items: [...w.items, it] });
          }
          setPicker(null);
        }}
      />
      {toast}
    </>
  );
}
