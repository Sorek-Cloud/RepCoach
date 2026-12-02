import { useState } from 'react';
import { db } from '../../db/db';
import { EQUIPMENT, MUSCLES, type Equipment, type Exercise, type ExerciseType, type Muscle, type Pattern } from '../../domain/types';
import { useExMap } from '../hooks';
import { navigate } from '../router';
import { Header, Icon, Seg, Sheet, Toggle } from '../components/ui';
import { ExerciseInfo } from '../components/ExerciseInfo';

const PATTERNS: Pattern[] = ['squat', 'hinge', 'lunge', 'horizontal-push', 'horizontal-pull', 'vertical-push', 'vertical-pull', 'isolation', 'core', 'conditioning'];

export function Library() {
  const ex = useExMap();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Exercise | 'new' | null>(null);
  if (!ex) return null;
  const all = Object.values(ex).sort((a, b) => a.name.localeCompare(b.name));
  const ql = q.toLowerCase();
  const list = q ? all.filter((e) => e.name.toLowerCase().includes(ql) || e.primary.some((m) => m.includes(ql)) || e.equipment.some((x) => x.includes(ql))) : all;

  return (
    <>
      <Header
        title="Exercise library"
        sub={`${all.length} exercises`}
        onBack
        right={
          <button className="btn primary sm" onClick={() => setOpen('new')}>
            {Icon.plus} New
          </button>
        }
      />
      <input className="input" placeholder="Search by name, muscle or equipment" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 12 }} />
      <div className="list">
        {list.map((e) => (
          <button key={e.id} className="list-item" onClick={() => setOpen(e)}>
            <div className="grow">
              <div className="title small">
                {e.name} {e.custom && <span className="pill info">custom</span>} {e.disliked && <span className="pill bad">disliked</span>}{' '}
                {e.unavailable && <span className="pill">unavailable</span>}
              </div>
              <div className="tiny muted">
                {e.primary.join(', ')} · {e.pattern} · {e.equipment.join(', ')}
              </div>
            </div>
            <span className="chev">{Icon.chev}</span>
          </button>
        ))}
      </div>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open === 'new' ? 'New exercise' : open?.name}>
        {open && <ExerciseForm key={open === 'new' ? 'new' : open.id} initial={open === 'new' ? undefined : open} all={all} onDone={() => setOpen(null)} />}
      </Sheet>
    </>
  );
}

function ExerciseForm({ initial, all, onDone }: { initial?: Exercise; all: Exercise[]; onDone: () => void }) {
  const [e, setE] = useState<Exercise>(
    initial ?? { id: '', name: '', type: 'weight', equipment: ['dumbbell'], primary: ['chest'], secondary: [], pattern: 'isolation', alternatives: [], custom: true }
  );
  const toggle = <T,>(list: T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const editableCore = !initial || initial.custom;

  const save = async () => {
    if (!e.name.trim()) return;
    if (!initial) {
      let id = 'custom-' + e.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
      while (all.some((x) => x.id === id)) id += '-2';
      await db.exercises.add({ ...e, id, name: e.name.trim() });
      // link alternatives both ways
      for (const a of e.alternatives) {
        const other = all.find((x) => x.id === a);
        if (other && !other.alternatives.includes(id)) await db.exercises.update(a, { alternatives: [...other.alternatives, id] });
      }
    } else {
      await db.exercises.put(e);
    }
    onDone();
  };

  return (
    <>
      {initial && (
        <div style={{ marginBottom: 16 }}>
          <ExerciseInfo ex={initial} />
        </div>
      )}
      {editableCore && (
        <>
          <label className="field">
            <span>Name</span>
            <input className="input" value={e.name} onChange={(x) => setE({ ...e, name: x.target.value })} />
          </label>
          <div className="field">
            <span>Type</span>
            <Seg<ExerciseType>
              value={e.type}
              onChange={(type) => setE({ ...e, type })}
              options={[
                { value: 'weight', label: 'Weight' },
                { value: 'bodyweight', label: 'Bodyweight' },
                { value: 'interval', label: 'Timed' }
              ]}
            />
          </div>
          <label className="field">
            <span>Movement pattern</span>
            <select className="input" value={e.pattern} onChange={(x) => setE({ ...e, pattern: x.target.value as Pattern })}>
              {PATTERNS.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <div className="field">
            <span>Primary muscles</span>
            <div className="row wrap" style={{ gap: 6 }}>
              {[...MUSCLES, 'cardio' as Muscle].map((m) => (
                <button key={m} className={`chip ${e.primary.includes(m) ? 'on' : ''}`} onClick={() => setE({ ...e, primary: toggle(e.primary, m) })}>
                  {m}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Equipment</span>
            <div className="row wrap" style={{ gap: 6 }}>
              {(['bodyweight', ...EQUIPMENT] as Equipment[]).map((m) => (
                <button key={m} className={`chip ${e.equipment.includes(m) ? 'on' : ''}`} onClick={() => setE({ ...e, equipment: toggle(e.equipment, m) })}>
                  {m}
                </button>
              ))}
            </div>
          </div>
          <div className="row between" style={{ marginBottom: 14 }}>
            <span>Main compound lift (kept across blocks)</span>
            <Toggle on={!!e.main} onChange={(v) => setE({ ...e, main: v })} />
          </div>
          <label className="field">
            <span>Alternatives (the coach may swap between these)</span>
            <select
              className="input"
              value=""
              onChange={(x) => x.target.value && setE({ ...e, alternatives: [...new Set([...e.alternatives, x.target.value])] })}
            >
              <option value="">Add an alternative…</option>
              {all
                .filter((a) => a.id !== e.id && !e.alternatives.includes(a.id))
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
          </label>
        </>
      )}
      {!editableCore && (
        <div className="small muted" style={{ marginBottom: 12 }}>
          {e.primary.join(', ')} · {e.pattern} · {e.equipment.join(', ')}
        </div>
      )}
      {e.alternatives.length > 0 && (
        <div className="row wrap" style={{ gap: 6, marginBottom: 14 }}>
          {e.alternatives.map((a) => (
            <span key={a} className="chip">
              {all.find((x) => x.id === a)?.name ?? a}
              {editableCore && (
                <button aria-label="Remove alternative" onClick={() => setE({ ...e, alternatives: e.alternatives.filter((x) => x !== a) })}>
                  ×
                </button>
              )}
            </span>
          ))}
        </div>
      )}
      <div className="row between" style={{ marginBottom: 12 }}>
        <div>
          <div>I don’t like this exercise</div>
          <div className="tiny muted">The coach will never suggest it</div>
        </div>
        <Toggle on={!!e.disliked} onChange={(v) => setE({ ...e, disliked: v })} />
      </div>
      <div className="row between" style={{ marginBottom: 16 }}>
        <div>
          <div>Unavailable at my gym</div>
          <div className="tiny muted">Excluded from suggestions</div>
        </div>
        <Toggle on={!!e.unavailable} onChange={(v) => setE({ ...e, unavailable: v })} />
      </div>
      <div className="btn-row">
        {initial && (
          <button
            className="btn"
            onClick={() => {
              onDone();
              navigate(`exercise/${initial.id}`);
            }}
          >
            View history
          </button>
        )}
        <button className="btn primary" onClick={save}>
          Save
        </button>
      </div>
    </>
  );
}
