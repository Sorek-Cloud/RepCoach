import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { db } from '../../db/db';
import { MEASUREMENTS, type ProgressPhoto } from '../../domain/types';
import { useSettings } from '../hooks';
import { Empty, Header, NumInput, Seg, Sheet, fmtDate, useToast } from '../components/ui';
import { LineChart } from '../components/LineChart';

async function compress(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const max = 1280;
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((res) => c.toBlob((b) => res(b ?? file), 'image/jpeg', 0.82));
  } catch {
    return file;
  }
}

function useObjectUrl(blob?: Blob) {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : undefined), [blob]);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);
  return url;
}

function Thumb({ p, selected, onClick }: { p: ProgressPhoto; selected: boolean; onClick: () => void }) {
  const url = useObjectUrl(p.blob);
  return (
    <button className={selected ? 'sel' : ''} onClick={onClick}>
      {url && <img src={url} alt={`${p.pose} ${fmtDate(p.date)}`} />}
      <div className="cap">
        {p.pose} · {fmtDate(p.date, { month: 'short', day: 'numeric' })}
      </div>
    </button>
  );
}

function Big({ p }: { p?: ProgressPhoto }) {
  const url = useObjectUrl(p?.blob);
  return <div>{url ? <img src={url} alt="" /> : null}</div>;
}

export function Body() {
  const settings = useSettings();
  const metrics = useLiveQuery(() => db.bodyMetrics.orderBy('date').toArray(), []);
  const photos = useLiveQuery(() => db.photos.orderBy('date').reverse().toArray(), []);
  const [tab, setTab] = useState<'stats' | 'photos'>('stats');
  const [logging, setLogging] = useState(false);
  const [goalOpen, setGoalOpen] = useState(false);
  const [chart, setChart] = useState<string>('weight');
  const [pose, setPose] = useState<ProgressPhoto['pose']>('front');
  const [sel, setSel] = useState<number[]>([]);
  const [toast, show] = useToast();
  if (!metrics || !photos) return null;

  const latest = [...metrics].reverse();
  const val = (key: string) => (m: (typeof metrics)[number]) => (key === 'weight' ? m.weight : key === 'bodyFat' ? m.bodyFat : m.measurements[key]);
  const points = metrics.filter((m) => val(chart)(m) !== undefined).map((m) => ({ x: m.date, y: val(chart)(m)! }));
  const latestOf = (key: string) => latest.find((m) => val(key)(m) !== undefined);
  const firstOf = (key: string) => metrics.find((m) => val(key)(m) !== undefined);
  const lengthUnit = settings.unit === 'kg' ? 'cm' : 'in';
  const keys = ['weight', 'bodyFat', ...MEASUREMENTS];
  const label = (k: string) => (k === 'weight' ? 'Body weight' : k === 'bodyFat' ? 'Body fat %' : k);
  const unitOf = (k: string) => (k === 'weight' ? settings.unit : k === 'bodyFat' ? '%' : lengthUnit);

  const selPhotos = sel.map((id) => photos.find((p) => p.id === id)).filter(Boolean) as ProgressPhoto[];

  return (
    <>
      <Header title="Body" onBack />
      <Seg
        value={tab}
        onChange={setTab}
        options={[
          { value: 'stats', label: 'Stats' },
          { value: 'photos', label: 'Photos' }
        ]}
      />
      {tab === 'stats' ? (
        <>
          <button className="btn primary block" style={{ margin: '12px 0' }} onClick={() => setLogging(true)}>
            Log measurements
          </button>
          {(() => {
            const w = latestOf('weight')?.weight;
            const g = settings.goalWeight;
            const toGo = g !== undefined && w !== undefined ? g - w : undefined;
            return (
              <button className="card row" style={{ width: '100%', textAlign: 'left' }} onClick={() => setGoalOpen(true)}>
                <div className="grow">
                  <div className="tiny muted">WEIGHT GOAL</div>
                  {g === undefined ? (
                    <div style={{ fontWeight: 700 }}>Set a goal weight</div>
                  ) : (
                    <>
                      <div style={{ fontWeight: 700 }}>
                        {g} {settings.unit}
                        {settings.goalDate ? ` by ${fmtDate(settings.goalDate, { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}
                      </div>
                      {toGo !== undefined && (
                        <div className="small muted">
                          {Math.abs(toGo) < 0.1 ? 'Reached 🎉' : `${Math.abs(toGo).toFixed(1)} ${settings.unit} to ${toGo < 0 ? 'lose' : 'gain'}`}
                        </div>
                      )}
                    </>
                  )}
                </div>
                <span className="small" style={{ color: 'var(--accent)' }}>
                  {g === undefined ? 'Set' : 'Edit'}
                </span>
              </button>
            );
          })()}
          <div className="row wrap" style={{ gap: 6, marginBottom: 10 }}>
            {keys
              .filter((k) => firstOf(k))
              .map((k) => (
                <button key={k} className={`chip ${chart === k ? 'on' : ''}`} onClick={() => setChart(k)} style={{ textTransform: 'capitalize' }}>
                  {label(k)}
                </button>
              ))}
          </div>
          <div className="card">
            <LineChart points={points} format={(v) => v.toFixed(1)} />
          </div>
          <div className="list">
            {keys.map((k) => {
              const l = latestOf(k);
              const f = firstOf(k);
              if (!l) return null;
              const d = val(k)(l)! - val(k)(f!)!;
              return (
                <button key={k} className="list-item" onClick={() => setChart(k)}>
                  <span className="grow" style={{ textTransform: 'capitalize' }}>
                    {label(k)}
                  </span>
                  <span style={{ fontWeight: 700 }}>
                    {val(k)(l)} {unitOf(k)}
                  </span>
                  {f !== l && (
                    <span className="pill" style={{ minWidth: 54, textAlign: 'center' }}>
                      {d > 0 ? '+' : ''}
                      {d.toFixed(1)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {metrics.length === 0 && <Empty>Log your weight and measurements to track them over time.</Empty>}
        </>
      ) : (
        <>
          <div className="card" style={{ marginTop: 12 }}>
            <div className="small muted" style={{ marginBottom: 8 }}>
              Photos stay on this phone only.
            </div>
            <Seg
              value={pose}
              onChange={setPose}
              options={[
                { value: 'front', label: 'Front' },
                { value: 'side', label: 'Side' },
                { value: 'back', label: 'Back' }
              ]}
            />
            <label className="btn primary block" style={{ marginTop: 10 }}>
              Add {pose} photo
              <input
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  await db.photos.add({ date: Date.now(), pose, blob: await compress(f) });
                  show('Photo saved');
                }}
              />
            </label>
          </div>
          {photos.length > 0 && (
            <>
              <div className="section-title">Tap two photos to compare</div>
              <div className="photo-grid">
                {photos.map((p) => (
                  <Thumb
                    key={p.id}
                    p={p}
                    selected={sel.includes(p.id!)}
                    onClick={() => setSel(sel.includes(p.id!) ? sel.filter((x) => x !== p.id) : [...sel.slice(-1), p.id!])}
                  />
                ))}
              </div>
            </>
          )}
          {photos.length === 0 && <Empty>No progress photos yet.</Empty>}
          <Sheet open={selPhotos.length === 2} onClose={() => setSel([])} title="Compare">
            {selPhotos.length === 2 && (
              <>
                {(() => {
                  const [a, b] = [...selPhotos].sort((x, y) => x.date - y.date);
                  return (
                    <>
                      <div className="compare-photos">
                        <Big p={a} />
                        <Big p={b} />
                      </div>
                      <div className="compare-photos small muted" style={{ marginTop: 6 }}>
                        <span>{fmtDate(a.date, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                        <span>
                          {fmtDate(b.date, { month: 'short', day: 'numeric', year: 'numeric' })} · {Math.round((b.date - a.date) / 86400000)} days later
                        </span>
                      </div>
                      <button
                        className="btn danger block"
                        style={{ marginTop: 12 }}
                        onClick={async () => {
                          if (!confirm('Delete the newer photo?')) return;
                          await db.photos.delete(b.id!);
                          setSel([]);
                        }}
                      >
                        Delete newer photo
                      </button>
                    </>
                  );
                })()}
              </>
            )}
          </Sheet>
        </>
      )}
      <Sheet open={goalOpen} onClose={() => setGoalOpen(false)} title="Weight goal">
        {goalOpen && <GoalEditor unit={settings.unit} weight={settings.goalWeight} date={settings.goalDate} onDone={() => setGoalOpen(false)} />}
      </Sheet>
      <Sheet open={logging} onClose={() => setLogging(false)} title="Log measurements">
        <LogForm
          unit={settings.unit}
          lengthUnit={lengthUnit}
          onSave={async (m) => {
            await db.bodyMetrics.add(m);
            setLogging(false);
            show('Saved');
          }}
        />
      </Sheet>
      {toast}
    </>
  );
}

function LogForm({ unit, lengthUnit, onSave }: { unit: string; lengthUnit: string; onSave: (m: { date: number; weight?: number; bodyFat?: number; measurements: Record<string, number> }) => void }) {
  const [weight, setWeight] = useState<number>();
  const [bf, setBf] = useState<number>();
  const [meas, setMeas] = useState<Record<string, number | undefined>>({});
  return (
    <>
      <div className="row">
        <label className="field grow">
          <span>Body weight ({unit})</span>
          <NumInput decimal className="input" value={weight} onChange={setWeight} />
        </label>
        <label className="field grow">
          <span>Body fat %</span>
          <NumInput decimal className="input" value={bf} onChange={setBf} />
        </label>
      </div>
      <div className="section-title" style={{ marginTop: 4 }}>
        Measurements ({lengthUnit}) · optional
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 10px' }}>
        {MEASUREMENTS.map((k) => (
          <label key={k} className="field">
            <span style={{ textTransform: 'capitalize' }}>{k}</span>
            <NumInput decimal className="input" value={meas[k]} onChange={(v) => setMeas({ ...meas, [k]: v })} />
          </label>
        ))}
      </div>
      <button
        className="btn primary block"
        onClick={() => {
          const measurements = Object.fromEntries(Object.entries(meas).filter(([, v]) => v !== undefined)) as Record<string, number>;
          if (weight === undefined && bf === undefined && !Object.keys(measurements).length) return;
          onSave({ date: Date.now(), weight, bodyFat: bf, measurements });
        }}
      >
        Save
      </button>
    </>
  );
}

function GoalEditor({ unit, weight, date, onDone }: { unit: string; weight?: number; date?: number; onDone: () => void }) {
  const [w, setW] = useState<number | undefined>(weight);
  const [d, setD] = useState(date ? new Date(date).toISOString().slice(0, 10) : '');
  return (
    <>
      <label className="field">
        <span>Goal body weight</span>
        <NumInput decimal value={w} onChange={setW} unit={unit} className="input" />
      </label>
      <label className="field">
        <span>Target date (optional)</span>
        <input className="input" type="date" value={d} onChange={(e) => setD(e.target.value)} />
      </label>
      <p className="small muted">The coach and AI trainer use this to pace your progress and advice.</p>
      <div className="btn-row">
        {weight !== undefined && (
          <button
            className="btn"
            onClick={async () => {
              await db.settings.update('main', { goalWeight: undefined, goalDate: undefined });
              onDone();
            }}
          >
            Clear
          </button>
        )}
        <button
          className="btn primary grow"
          disabled={w === undefined || w <= 0}
          onClick={async () => {
            await db.settings.update('main', { goalWeight: w, goalDate: d ? new Date(d + 'T12:00:00').getTime() : undefined });
            onDone();
          }}
        >
          Save
        </button>
      </div>
    </>
  );
}
