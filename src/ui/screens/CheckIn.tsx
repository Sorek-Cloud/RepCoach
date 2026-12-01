import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../../db/db';
import { saveCheckIn } from '../../db/actions';
import { BODY_AREAS, EQUIPMENT, type BodyArea, type Equipment, type Goal } from '../../domain/types';
import { useSettings } from '../hooks';
import { navigate } from '../router';
import { Header, fmtDate } from '../components/ui';

const GOALS: { value: Goal; label: string }[] = [
  { value: 'muscle', label: 'Build muscle' },
  { value: 'strength', label: 'Get stronger' },
  { value: 'fatloss', label: 'Lose fat' },
  { value: 'general', label: 'General fitness' }
];

export function CheckInScreen() {
  const settings = useSettings();
  const last = useLiveQuery(() => db.checkins.orderBy('date').last(), []);
  const [energy, setEnergy] = useState<number | null>(null);
  const [pain, setPain] = useState<BodyArea[]>([]);
  const [unavailable, setUnavailable] = useState<Equipment[]>([]);
  const [goal, setGoal] = useState<Goal | null>(null);
  const [days, setDays] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const g = goal ?? settings.goal;
  const d = days ?? settings.plannedDaysPerWeek;
  const toggle = <T,>(list: T[], v: T, set: (l: T[]) => void) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const submit = async () => {
    setSaving(true);
    await saveCheckIn({ date: Date.now(), energy: energy ?? 3, pain, unavailable, goal: g, daysAvailable: d, notes: notes.trim() || undefined });
    setSaving(false);
    navigate('coach', true);
  };

  return (
    <>
      <Header title="Weekly check-in" sub={last ? `Last check-in ${fmtDate(last.date)}` : 'Takes about 30 seconds'} onBack />

      <div className="card">
        <h2>How’s your energy?</h2>
        <div className="row" style={{ gap: 6, marginTop: 10 }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} className={`chip grow ${energy === n ? 'on' : ''}`} style={{ justifyContent: 'center' }} onClick={() => setEnergy(n)}>
              {['😫', '😕', '😐', '🙂', '💪'][n - 1]} {n}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <h2>Any pain or injuries?</h2>
        <div className="small muted">The coach will suggest swaps for exercises that load these areas.</div>
        <div className="row wrap" style={{ gap: 6, marginTop: 10 }}>
          <button className={`chip ${pain.length === 0 ? 'on' : ''}`} onClick={() => setPain([])}>
            None
          </button>
          {BODY_AREAS.map((a) => (
            <button key={a} className={`chip ${pain.includes(a) ? 'on' : ''}`} onClick={() => toggle(pain, a, setPain)}>
              {a}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <h2>Any equipment you can’t use?</h2>
        <div className="row wrap" style={{ gap: 6, marginTop: 10 }}>
          <button className={`chip ${unavailable.length === 0 ? 'on' : ''}`} onClick={() => setUnavailable([])}>
            All available
          </button>
          {EQUIPMENT.map((e) => (
            <button key={e} className={`chip ${unavailable.includes(e) ? 'on' : ''}`} onClick={() => toggle(unavailable, e, setUnavailable)}>
              {e}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <h2>Your goal</h2>
        <div className="row wrap" style={{ gap: 6, marginTop: 10 }}>
          {GOALS.map((o) => (
            <button key={o.value} className={`chip ${g === o.value ? 'on' : ''}`} onClick={() => setGoal(o.value)}>
              {o.label}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <h2>Days you can train next week</h2>
        <div className="row" style={{ gap: 6, marginTop: 10 }}>
          {[2, 3, 4, 5, 6].map((n) => (
            <button key={n} className={`chip grow ${d === n ? 'on' : ''}`} style={{ justifyContent: 'center' }} onClick={() => setDays(n)}>
              {n}
            </button>
          ))}
        </div>
      </div>

      <label className="field">
        <span>Anything else? (optional)</span>
        <textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Sleep, stress, travel…" />
      </label>

      <button className="btn primary big block" disabled={saving} onClick={submit}>
        {saving ? 'Checking in…' : 'Submit check-in'}
      </button>
    </>
  );
}
