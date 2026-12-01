import { useRef, useState } from 'react';
import { db } from '../../db/db';
import { download, exportCSV, exportJSON, generateFakeData, importJSON, resetAll } from '../../db/actions';
import type { Goal, Settings } from '../../domain/types';
import { useSettings } from '../hooks';
import { Header, NumInput, Seg, Toggle, useToast } from '../components/ui';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="list-item">
      <div className="grow">
        <div>{label}</div>
        {hint && <div className="tiny muted">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

function Num({ value, onChange, unit, min = 0, max = 999 }: { value: number; onChange: (v: number) => void; unit?: string; min?: number; max?: number }) {
  return (
    <div style={{ width: 96 }}>
      <NumInput decimal className="input" unit={unit} value={value} onChange={(v) => v !== undefined && v >= min && v <= max && onChange(v)} />
    </div>
  );
}

export function SettingsScreen() {
  const s = useSettings();
  const [toast, show] = useToast();
  const [taps, setTaps] = useState(0);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<Settings>) => db.settings.update('main', patch);
  const stamp = new Date().toISOString().slice(0, 10);

  return (
    <>
      <Header title="Settings" onBack />

      <div className="section-title">General</div>
      <div className="list">
        <Row label="Units" hint="Changing units doesn’t convert past logs">
          <div style={{ width: 120 }}>
            <Seg
              value={s.unit}
              onChange={(unit) =>
                set({
                  unit,
                  ...(unit === 'kg' && s.smallIncrement === 5 ? { smallIncrement: 2.5, bigIncrement: 5 } : {}),
                  ...(unit === 'lb' && s.smallIncrement === 2.5 ? { smallIncrement: 5, bigIncrement: 10 } : {})
                })
              }
              options={[
                { value: 'lb', label: 'lb' },
                { value: 'kg', label: 'kg' }
              ]}
            />
          </div>
        </Row>
        <Row label="Default rest" hint="For exercises you add">
          <Num value={s.defaultRest} unit="s" onChange={(v) => set({ defaultRest: v })} />
        </Row>
        <Row label="Sounds" hint="Timer beeps (turn off silent mode on iPhone)">
          <Toggle on={s.sound} onChange={(v) => set({ sound: v })} />
        </Row>
        <Row label="Theme">
          <div style={{ width: 140 }}>
            <Seg
              value={s.theme}
              onChange={(theme) => set({ theme })}
              options={[
                { value: 'dark', label: 'Dark' },
                { value: 'light', label: 'Light' }
              ]}
            />
          </div>
        </Row>
      </div>

      <div className="section-title">Coach</div>
      <div className="list">
        <div className="list-item" style={{ display: 'block' }}>
          <div style={{ marginBottom: 8 }}>When should the coach ask you?</div>
          <Seg
            value={s.coachTiming}
            onChange={(coachTiming) => set({ coachTiming })}
            options={[
              { value: 'afterWorkout', label: 'After each workout' },
              { value: 'weekly', label: 'Weekly check-in' }
            ]}
          />
        </div>
        <Row label="Check-in day">
          <select className="input" style={{ width: 150 }} value={s.checkInDay} onChange={(e) => set({ checkInDay: Number(e.target.value) })}>
            {DAYS.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
        </Row>
        <Row label="Goal">
          <select className="input" style={{ width: 150 }} value={s.goal} onChange={(e) => set({ goal: e.target.value as Goal })}>
            <option value="muscle">Build muscle</option>
            <option value="strength">Get stronger</option>
            <option value="fatloss">Lose fat</option>
            <option value="general">General fitness</option>
          </select>
        </Row>
        <Row label="Training days per week" hint="Used by the schedule rule">
          <Num value={s.plannedDaysPerWeek} min={1} max={7} onChange={(v) => set({ plannedDaysPerWeek: Math.round(v) })} />
        </Row>
        <Row label="Block length" hint="Weeks before proposing a new block (4–8)">
          <Num value={s.blockWeeks} unit="wk" min={4} max={8} onChange={(v) => set({ blockWeeks: Math.round(v) })} />
        </Row>
        <Row label="Deload every" hint="Weeks between deload suggestions (4–8)">
          <Num value={s.deloadEveryWeeks} unit="wk" min={4} max={8} onChange={(v) => set({ deloadEveryWeeks: Math.round(v) })} />
        </Row>
        <Row label="Small weight jump" hint="Dumbbell, cable, upper body">
          <Num value={s.smallIncrement} unit={s.unit} min={0.5} max={50} onChange={(v) => set({ smallIncrement: v })} />
        </Row>
        <Row label="Big weight jump" hint="Squat, deadlift, hip thrust">
          <Num value={s.bigIncrement} unit={s.unit} min={0.5} max={100} onChange={(v) => set({ bigIncrement: v })} />
        </Row>
        <Row label="Sessions to progress" hint="Top of range this many times in a row">
          <Num value={s.progressSessions} min={1} max={6} onChange={(v) => set({ progressSessions: Math.round(v) })} />
        </Row>
        <Row label="Sessions to call it a struggle" hint="Well below the range this many times">
          <Num value={s.struggleSessions} min={1} max={6} onChange={(v) => set({ struggleSessions: Math.round(v) })} />
        </Row>
        <Row label="Plateau after" hint="Sessions with no improvement">
          <Num value={s.plateauSessions} min={2} max={8} onChange={(v) => set({ plateauSessions: Math.round(v) })} />
        </Row>
        <Row label="Don’t re-ask after reject" hint="Days before a rejected idea can return">
          <Num value={s.rejectCooldownDays} unit="d" min={7} max={180} onChange={(v) => set({ rejectCooldownDays: Math.round(v) })} />
        </Row>
      </div>

      <div className="section-title">Backup</div>
      <p className="small muted" style={{ marginTop: 0 }}>
        Your data lives only on this phone. Export a backup regularly (save it to Files or iCloud Drive).
      </p>
      <div className="stack">
        <button
          className="btn block"
          onClick={async () => {
            download(`repcoach-backup-${stamp}.json`, await exportJSON(), 'application/json');
            await db.meta.put({ key: 'lastBackup', value: Date.now() });
          }}
        >
          Export full backup (JSON)
        </button>
        <button className="btn block" onClick={async () => download(`repcoach-history-${stamp}.csv`, await exportCSV(), 'text/csv')}>
          Export workout history (CSV)
        </button>
        <button className="btn block" onClick={() => file.current?.click()}>
          Import backup…
        </button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          style={{ display: 'none' }}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            if (!confirm('Importing replaces ALL data on this phone with the backup. Continue?')) return;
            try {
              await importJSON(await f.text());
              show('Backup restored');
            } catch (err) {
              alert((err as Error).message);
            }
          }}
        />
      </div>

      <div className="section-title">About</div>
      <div className="list">
        <button
          className="list-item"
          onClick={() => {
            const n = taps + 1;
            setTaps(n);
            if (n >= 5 && !s.devUnlocked) {
              set({ devUnlocked: true });
              show('Developer options unlocked');
            }
          }}
        >
          <span className="grow">RepCoach</span>
          <span className="muted small">version 1.0.0</span>
        </button>
      </div>

      {s.devUnlocked && (
        <>
          <div className="section-title">Developer</div>
          <div className="stack">
            <button
              className="btn block"
              disabled={busy}
              onClick={async () => {
                if (!confirm('Add 12 weeks of fake workout history? Use this to preview the coach. Reset all data afterwards to start fresh.')) return;
                setBusy(true);
                const n = await generateFakeData();
                setBusy(false);
                show(`Added ${n} fake workouts — check the Coach tab`);
              }}
            >
              {busy ? 'Generating…' : 'Generate 12 weeks of fake history'}
            </button>
            <button
              className="btn danger block"
              onClick={async () => {
                if (!confirm('Erase ALL data and start over with Block 1? This cannot be undone.')) return;
                await resetAll();
              }}
            >
              Reset all data
            </button>
            <button className="btn ghost block" onClick={() => set({ devUnlocked: false })}>
              Hide developer options
            </button>
          </div>
        </>
      )}
      {toast}
    </>
  );
}
