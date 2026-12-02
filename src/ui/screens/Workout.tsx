import { useEffect, useMemo, useRef, useState } from 'react';
import { db } from '../../db/db';
import { discardSession, makeEntry } from '../../db/actions';
import { clock, computeRecords, detectSetPRs, formatSets, hasHistory, lastEntry, recordsBefore, type ExerciseRecords } from '../../domain/calc';
import { targetLabel, uid, type ExMap } from '../../domain/program';
import type { Exercise, Session, SessionEntry, SetLog } from '../../domain/types';
import { useActiveSession, useDoneSessions, useExMap, useNow, useSettings } from '../hooks';
import { navigate } from '../router';
import { Header, Icon, NumInput, Sheet } from '../components/ui';
import { beep, doneChime, unlockAudio } from '../audio';
import { groupItems } from './Preview';
import { IntervalTimer } from '../components/IntervalTimer';
import { ExerciseInfo } from '../components/ExerciseInfo';
import { TrainerChat } from './Trainer';

function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        lock = await navigator.wakeLock.request('screen');
      } catch {
        /* denied or unsupported */
      }
    };
    void acquire();
    const onVis = () => {
      if (document.visibilityState === 'visible' && !cancelled) void acquire();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
}

interface Rest {
  endsAt: number;
  total: number;
}

export function Workout() {
  const session = useActiveSession();
  const history = useDoneSessions();
  const ex = useExMap();
  const settings = useSettings();
  const now = useNow(500);
  const [rest, setRest] = useState<Rest | null>(null);
  const [flash, setFlash] = useState(false);
  const [pr, setPr] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [swapFor, setSwapFor] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [timerFor, setTimerFor] = useState<string | null>(null);
  const [wMenu, setWMenu] = useState(false);
  const [guideFor, setGuideFor] = useState<string | null>(null);
  const [trainer, setTrainer] = useState<{ input?: string } | null>(null);
  const cued = useRef<number>(-1);
  useWakeLock(!!session);

  // Rest countdown: 3-2-1 beeps, then flash.
  useEffect(() => {
    if (!rest) return;
    const left = Math.ceil((rest.endsAt - now) / 1000);
    if (left <= 3 && left > 0 && cued.current !== left) {
      cued.current = left;
      beep(660, 120);
    }
    if (left <= 0) {
      cued.current = -1;
      setRest(null);
      doneChime();
      setFlash(true);
      setTimeout(() => setFlash(false), 1600);
    }
  }, [now, rest]);

  useEffect(() => {
    if (!pr) return;
    const t = setTimeout(() => setPr(null), 3500);
    return () => clearTimeout(t);
  }, [pr]);

  const records = useMemo(() => {
    const m: Record<string, { rec: ExerciseRecords; has: boolean }> = {};
    if (!session || !history) return m;
    for (const e of session.entries) {
      if (!m[e.exerciseId]) m[e.exerciseId] = { rec: computeRecords(history, e.exerciseId), has: hasHistory(history, e.exerciseId) };
    }
    return m;
  }, [session?.entries.map((e) => e.exerciseId).join(), history]);

  if (session === null) {
    return (
      <>
        <Header title="No workout in progress" onBack={() => navigate('today')} />
        <button className="btn primary block" onClick={() => navigate('today')}>
          Back to Today
        </button>
      </>
    );
  }
  if (!session || !ex || !history) return null;

  const save = (s: Session) => db.sessions.put(s);
  const updateEntry = (key: string, fn: (e: SessionEntry) => void) => {
    const s: Session = JSON.parse(JSON.stringify(session));
    const e = s.entries.find((x) => x.key === key);
    if (!e) return;
    fn(e);
    void save(s);
  };

  const groups = groupItems(session.entries.map((e) => ({ ...e, supersetGroup: e.target.supersetGroup })));
  const current = findCurrent(session);

  const toggleSet = (entry: SessionEntry, i: number) => {
    unlockAudio();
    const set = entry.sets[i];
    const willBeDone = !set.done;
    updateEntry(entry.key, (e) => {
      e.sets[i].done = willBeDone;
      if (willBeDone && e.sets[i].reps === undefined && !e.target.workSec) e.sets[i].reps = e.target.repMin;
    });
    if (!willBeDone) return;
    // PR check
    const r = records[entry.exerciseId];
    if (r) {
      const live = { ...entry, sets: entry.sets.map((s, j) => (j === i ? { ...s, done: true } : s)) };
      const prs = detectSetPRs(recordsBefore(r.rec, live, i), live.sets[i], ex[entry.exerciseId], r.has);
      if (prs.length) {
        setPr(`🏆 New PR — ${ex[entry.exerciseId]?.name}: ${prs.join(', ')}`);
        beep(1046, 250);
      }
    }
    // Rest timer
    const allDone = session.entries.every((e) => e.skipped || e.sets.every((s, j) => s.done || (e.key === entry.key && j === i)));
    const restSec = entry.target.restSec;
    if (!allDone && restSec > 0) {
      cued.current = -1;
      setRest({ endsAt: Date.now() + restSec * 1000, total: restSec });
    } else if (allDone) {
      setRest(null);
      doneChime();
    }
  };

  const elapsed = now - session.startedAt;
  const menuEntry = session.entries.find((e) => e.key === menu);
  const timerEntry = session.entries.find((e) => e.key === timerFor);

  const finish = () => {
    const incomplete = session.entries.some((e) => !e.skipped && e.sets.some((s) => !s.done));
    if (incomplete && !confirm('Some sets are not checked off. Finish anyway? Unchecked sets will not be logged.')) return;
    navigate(`finish/${session.id}`);
  };

  return (
    <>
      <Header
        title={session.workoutName}
        sub={
          <span>
            <span style={{ fontVariantNumeric: 'tabular-nums' }}>{clock(elapsed / 1000)}</span> elapsed
            {session.deload ? ' · Deload' : ''}
          </span>
        }
        onBack={() => navigate('today')}
        right={
          <>
            {settings.trainerEnabled && (
              <button className="icon-btn" aria-label="Ask the trainer" onClick={() => setTrainer({})}>
                {Icon.chat}
              </button>
            )}
            <button className="icon-btn" aria-label="Workout options" onClick={() => setWMenu(true)}>
              {Icon.more}
            </button>
            <button className="btn good sm" onClick={finish}>
              Finish
            </button>
          </>
        }
      />

      {groups.map((g, gi) => {
        const cards = g.map((e) => {
          const entry = session.entries.find((x) => x.key === e.key)!;
          return (
            <ExerciseCard
              key={entry.key}
              entry={entry}
              ex={ex[entry.exerciseId]}
              exMap={ex}
              unit={settings.unit}
              last={lastEntry(history, entry.exerciseId)}
              rec={records[entry.exerciseId]}
              current={current}
              onToggle={(i) => toggleSet(entry, i)}
              onChange={(fn) => updateEntry(entry.key, fn)}
              onMenu={() => setMenu(entry.key)}
              onInfo={() => setGuideFor(entry.exerciseId)}
              onTimer={() => {
                unlockAudio();
                setTimerFor(entry.key);
              }}
            />
          );
        });
        if (g.length > 1) {
          const rounds = Math.min(...g.map((e) => session.entries.find((x) => x.key === e.key)!.sets.filter((s) => s.done).length));
          return (
            <div key={gi} className="superset">
              <div className="superset-label">
                Superset · round {Math.min(rounds + 1, g[0].sets.length)} of {g[0].sets.length}
              </div>
              {cards}
              <div className="small muted" style={{ margin: '-2px 0 0 4px' }}>
                Do one set of each, then rest {g[g.length - 1].target.restSec}s
              </div>
            </div>
          );
        }
        return cards;
      })}

      <button className="btn block" style={{ marginTop: 4 }} onClick={() => setAdding(true)}>
        {Icon.plus} Add exercise
      </button>

      {rest && (
        <div className="rest-bar">
          <div className="progress">
            <div style={{ width: `${Math.max(0, Math.min(100, ((rest.endsAt - now) / 1000 / rest.total) * 100))}%` }} />
          </div>
          <div className="inner">
            <div className="grow">
              <div className="tiny muted">REST</div>
              <div className="rest-time">{clock((rest.endsAt - now) / 1000)}</div>
            </div>
            <button className="btn sm" onClick={() => setRest({ ...rest, endsAt: Math.max(Date.now() + 1000, rest.endsAt - 15000) })}>
              −15s
            </button>
            <button className="btn sm" onClick={() => setRest({ endsAt: rest.endsAt + 15000, total: rest.total + 15 })}>
              +15s
            </button>
            <button className="btn sm primary" onClick={() => setRest(null)}>
              Skip
            </button>
          </div>
        </div>
      )}

      {flash && (
        <div className="flash" onClick={() => setFlash(false)}>
          GO!
        </div>
      )}
      {pr && <div className="pr-toast">{pr}</div>}

      {timerEntry && (
        <IntervalTimer
          name={ex[timerEntry.exerciseId]?.name ?? ''}
          rounds={timerEntry.sets.length}
          workSec={timerEntry.target.workSec ?? 30}
          offSec={timerEntry.target.offSec ?? 30}
          startRound={timerEntry.sets.filter((s) => s.done).length}
          onRoundDone={(r) =>
            updateEntry(timerEntry.key, (e) => {
              if (e.sets[r]) {
                e.sets[r].done = true;
                e.sets[r].durationSec = e.target.workSec ?? 30;
              }
            })
          }
          onClose={() => setTimerFor(null)}
        />
      )}

      <Sheet open={!!menuEntry} onClose={() => setMenu(null)} title={menuEntry ? ex[menuEntry.exerciseId]?.name : ''}>
        {menuEntry && (
          <EntryMenu
            entry={menuEntry}
            ex={ex[menuEntry.exerciseId]}
            onClose={() => setMenu(null)}
            onSwap={() => {
              setSwapFor(menuEntry.key);
              setMenu(null);
            }}
            onGuide={() => {
              setGuideFor(menuEntry.exerciseId);
              setMenu(null);
            }}
            onNote={() => {
              setNoteFor(menuEntry.key);
              setMenu(null);
            }}
            update={(fn) => updateEntry(menuEntry.key, fn)}
            move={(dir) => {
              const s: Session = JSON.parse(JSON.stringify(session));
              const idx = s.entries.findIndex((x) => x.key === menuEntry.key);
              const j = idx + dir;
              if (j < 0 || j >= s.entries.length) return;
              [s.entries[idx], s.entries[j]] = [s.entries[j], s.entries[idx]];
              void save(s);
            }}
            remove={() => {
              const s: Session = JSON.parse(JSON.stringify(session));
              s.entries = s.entries.filter((x) => x.key !== menuEntry.key);
              void save(s);
              setMenu(null);
            }}
          />
        )}
      </Sheet>

      <ExercisePicker
        open={!!swapFor || adding}
        title={swapFor ? 'Swap for today' : 'Add exercise'}
        ex={ex}
        suggested={swapFor ? ex[session.entries.find((e) => e.key === swapFor)?.exerciseId ?? '']?.alternatives ?? [] : []}
        onClose={() => {
          setSwapFor(null);
          setAdding(false);
        }}
        onPick={(id) => {
          const s: Session = JSON.parse(JSON.stringify(session));
          const pick = ex[id];
          if (swapFor) {
            const idx = s.entries.findIndex((x) => x.key === swapFor);
            const old = s.entries[idx];
            const target = { ...old.target, exerciseId: id, perSide: pick.perSide, targetWeight: undefined };
            if (pick.type === 'interval') Object.assign(target, { workSec: old.target.workSec ?? 30, offSec: old.target.offSec ?? 30 });
            const fresh = makeEntry(target, history, old.key);
            s.entries[idx] = { ...fresh, swappedFrom: old.swappedFrom ?? old.exerciseId };
          } else {
            const target =
              pick.type === 'interval'
                ? { id: uid(), exerciseId: id, sets: 3, workSec: 30, offSec: 30, restSec: 30 }
                : { id: uid(), exerciseId: id, sets: 3, repMin: 10, repMax: 12, restSec: settings.defaultRest, perSide: pick.perSide };
            const fresh = makeEntry(target, history, uid('k'));
            delete fresh.itemId; // not part of the program
            s.entries.push(fresh);
          }
          void save(s);
          setSwapFor(null);
          setAdding(false);
        }}
      />

      <Sheet open={!!guideFor} onClose={() => setGuideFor(null)} title={guideFor ? ex[guideFor]?.name : ''}>
        {guideFor && ex[guideFor] && (
          <ExerciseInfo
            ex={ex[guideFor]}
            onAsk={
              settings.trainerEnabled
                ? () => {
                    const name = ex[guideFor].name;
                    setGuideFor(null);
                    setTrainer({ input: `Give me quick form cues for ${name}.` });
                  }
                : undefined
            }
          />
        )}
      </Sheet>

      {trainer && (
        <TrainerChat
          overlay
          effort="low"
          initialInput={trainer.input}
          context={{
            screen: 'workout',
            detail: (() => {
              const c = current && session.entries.find((e) => e.key === current.key);
              return `in workout ${session.workoutId} (${session.workoutName})${c ? `, next up: ${ex[c.exerciseId]?.name} set ${current!.set + 1}` : ''}`;
            })()
          }}
          starters={[
            { label: 'What weight for this set?', text: 'What weight and reps should I do for my next set? Check what I’ve logged today.' },
            { label: 'Form cues', text: 'Give me 3 quick form cues for the exercise I’m on now.' },
            { label: 'This hurts', text: 'Something hurts on this exercise. What should I do right now?' },
            { label: 'Short on time', text: 'I’m short on time. How should I trim the rest of this workout?' }
          ]}
          onClose={() => setTrainer(null)}
        />
      )}

      <Sheet open={!!noteFor} onClose={() => setNoteFor(null)} title="Exercise note">
        {noteFor && <NoteEditor initial={session.entries.find((e) => e.key === noteFor)?.notes ?? ''} onSave={(t) => { updateEntry(noteFor, (e) => (e.notes = t || undefined)); setNoteFor(null); }} />}
      </Sheet>

      <Sheet open={wMenu} onClose={() => setWMenu(false)} title="Workout">
        <div className="stack">
          <NoteEditor
            label="Workout notes"
            initial={session.notes ?? ''}
            onSave={(t) => {
              void save({ ...session, notes: t || undefined });
              setWMenu(false);
            }}
          />
          <hr className="sep" />
          <button
            className="btn danger block"
            onClick={async () => {
              if (!confirm('Discard this workout? Nothing from it will be saved.')) return;
              await discardSession(session.id!);
              navigate('today', true);
            }}
          >
            Discard workout
          </button>
        </div>
      </Sheet>
    </>
  );
}

/** The next set to do: respects superset alternation. */
function findCurrent(s: Session): { key: string; set: number } | null {
  const groups = groupItems(s.entries.map((e) => ({ ...e, supersetGroup: e.target.supersetGroup })));
  for (const g of groups) {
    const live = g.map((x) => s.entries.find((e) => e.key === x.key)!).filter((e) => !e.skipped);
    if (!live.length) continue;
    if (live.length === 1) {
      const i = live[0].sets.findIndex((x) => !x.done);
      if (i >= 0) return { key: live[0].key, set: i };
      continue;
    }
    const rounds = Math.max(...live.map((e) => e.sets.length));
    for (let r = 0; r < rounds; r++) {
      for (const e of live) if (e.sets[r] && !e.sets[r].done) return { key: e.key, set: r };
    }
  }
  return null;
}

function ExerciseCard({
  entry,
  ex,
  exMap,
  unit,
  last,
  rec,
  current,
  onToggle,
  onChange,
  onMenu,
  onInfo,
  onTimer
}: {
  entry: SessionEntry;
  ex: Exercise | undefined;
  exMap: ExMap;
  unit: string;
  last: SessionEntry | undefined;
  rec: { rec: ExerciseRecords; has: boolean } | undefined;
  current: { key: string; set: number } | null;
  onToggle: (i: number) => void;
  onChange: (fn: (e: SessionEntry) => void) => void;
  onMenu: () => void;
  onInfo: () => void;
  onTimer: () => void;
}) {
  const isInterval = ex?.type === 'interval' || !!entry.target.workSec;
  const isBW = ex?.type === 'bodyweight' && !entry.addWeight && !entry.target.targetWeight;
  const allDone = entry.sets.length > 0 && entry.sets.every((s) => s.done);
  const isCardioMachine = ex?.equipment.includes('cardio machine');
  const repsHint = entry.target.toFailure ? 'max' : entry.target.repMin !== undefined ? `${entry.target.repMin}${entry.target.repMax !== entry.target.repMin ? `–${entry.target.repMax}` : ''}` : '';

  return (
    <div className={`ex-card ${allDone ? 'done' : ''} ${entry.skipped ? 'skipped' : ''}`}>
      <div className="ex-head">
        <div className="grow">
          <h3 className="ex-name" role="button" tabIndex={0} onClick={onInfo} aria-label={`${ex?.name ?? entry.exerciseId}: muscles and demo`}>
            {ex?.name ?? entry.exerciseId}
            <span className="info-ico">{Icon.info}</span>
            {entry.pain && <span className="pill bad" style={{ marginLeft: 8, verticalAlign: 'middle' }}>pain</span>}
          </h3>
        </div>
        <button className="icon-btn" aria-label="Exercise options" onClick={onMenu} style={{ marginTop: -8 }}>
          {Icon.more}
        </button>
      </div>
      <div className="ex-meta">
        {targetLabel(entry.target, ex, unit)}
        {entry.swappedFrom && <> · swapped from {exMap[entry.swappedFrom]?.name}</>}
        {last && <div className="faint">Last time: {formatSets(last, unit)}</div>}
        {entry.notes && <div style={{ color: 'var(--text)', marginTop: 2 }}>📝 {entry.notes}</div>}
      </div>
      {entry.skipped ? (
        <div className="ex-meta">Skipped today</div>
      ) : isInterval ? (
        <>
          <div style={{ padding: '0 16px 8px' }}>
            <div className="row wrap" style={{ gap: 6, marginBottom: 10 }}>
              {entry.sets.map((s, i) => (
                <button key={i} className={`chip ${s.done ? 'on' : ''}`} onClick={() => onToggle(i)} aria-label={`Round ${i + 1}`}>
                  {s.done ? '✓' : ''} Round {i + 1}
                </button>
              ))}
            </div>
            {!allDone && (
              <button className="btn primary block" onClick={onTimer}>
                ▶ Start interval timer
              </button>
            )}
            {isCardioMachine && (
              <div className="row" style={{ marginTop: 10 }}>
                <label className="grow">
                  <span className="tiny muted">Distance (mi)</span>
                  <NumInput decimal value={entry.sets[0]?.distance} onChange={(v) => onChange((e) => (e.sets[0].distance = v))} placeholder="—" />
                </label>
                <label className="grow">
                  <span className="tiny muted">Calories</span>
                  <NumInput value={entry.sets[0]?.calories} onChange={(v) => onChange((e) => (e.sets[0].calories = v))} placeholder="—" />
                </label>
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <div className={`set-head ${isBW ? 'bw' : ''}`}>
            <span>Set</span>
            {!isBW && (
              <>
                <span>{ex?.type === 'bodyweight' ? `+${unit}` : unit}</span>
                <span />
              </>
            )}
            <span>Reps{entry.target.perSide ? '/leg' : ''}</span>
            <span />
          </div>
          {entry.sets.map((s, i) => {
            const isCur = current?.key === entry.key && current.set === i;
            const prs = s.done && rec ? detectSetPRs(recordsBefore(rec.rec, entry, i), s, ex, rec.has) : [];
            return (
              <div key={i} className={`set-row ${isBW ? 'bw' : ''} ${isCur ? 'current' : ''} ${s.done ? 'is-done' : ''}`}>
                <span className="set-num">{prs.length ? <span title={prs.join(', ')}>🏆</span> : i + 1}</span>
                {!isBW && (
                  <>
                    <NumInput decimal value={s.weight} placeholder="0" ariaLabel={`Set ${i + 1} weight`} onChange={(v) =>
                        onChange((e) => {
                          const prev = e.sets[i].weight;
                          e.sets[i].weight = v;
                          // carry the new weight to later, unfinished sets that still matched the old value
                          for (let j = i + 1; j < e.sets.length; j++) if (!e.sets[j].done && (e.sets[j].weight === undefined || e.sets[j].weight === prev)) e.sets[j].weight = v;
                        })
                      } />
                    <span className="x">×</span>
                  </>
                )}
                <NumInput value={s.reps} placeholder={repsHint} ariaLabel={`Set ${i + 1} reps`} onChange={(v) => onChange((e) => (e.sets[i].reps = v))} />
                <button className={`check ${s.done ? 'on' : ''}`} aria-label={`Complete set ${i + 1}`} onClick={() => onToggle(i)}>
                  {Icon.check}
                </button>
              </div>
            );
          })}
          <div className="ex-foot">
            <button
              className="btn ghost sm"
              onClick={() =>
                onChange((e) => {
                  const prev: SetLog = e.sets[e.sets.length - 1] ?? { done: false };
                  e.sets.push({ done: false, weight: prev.weight, reps: prev.reps });
                })
              }
            >
              + Add set
            </button>
            {entry.sets.length > 1 && (
              <button className="btn ghost sm" onClick={() => onChange((e) => void e.sets.pop())}>
                − Remove set
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function EntryMenu({
  entry,
  ex,
  onSwap,
  onGuide,
  onNote,
  update,
  move,
  remove,
  onClose
}: {
  entry: SessionEntry;
  ex: Exercise | undefined;
  onSwap: () => void;
  onGuide: () => void;
  onNote: () => void;
  update: (fn: (e: SessionEntry) => void) => void;
  move: (dir: number) => void;
  remove: () => void;
  onClose: () => void;
}) {
  return (
    <div className="list" style={{ marginBottom: 0 }}>
      <button className="list-item" onClick={onGuide}>
        <span className="grow">Exercise guide (muscles & demo)</span>
      </button>
      <button className="list-item" onClick={onSwap}>
        <span className="grow">Swap exercise (today only)</span>
      </button>
      <button
        className="list-item"
        onClick={() => {
          update((e) => (e.skipped = !e.skipped));
          onClose();
        }}
      >
        <span className="grow">{entry.skipped ? 'Un-skip exercise' : 'Skip exercise'}</span>
      </button>
      <button
        className="list-item"
        onClick={() => {
          update((e) => (e.pain = !e.pain));
          onClose();
        }}
      >
        <span className="grow">{entry.pain ? 'Remove pain flag' : 'Flag pain / discomfort'}</span>
        <span className="tiny faint">coach will suggest an alternative</span>
      </button>
      <button className="list-item" onClick={onNote}>
        <span className="grow">{entry.notes ? 'Edit note' : 'Add note'}</span>
      </button>
      {ex?.type === 'bodyweight' && (
        <button
          className="list-item"
          onClick={() => {
            update((e) => (e.addWeight = !e.addWeight));
            onClose();
          }}
        >
          <span className="grow">{entry.addWeight ? 'Log reps only' : 'Log added weight'}</span>
        </button>
      )}
      <button className="list-item" onClick={() => move(-1)}>
        <span className="grow">Move up</span>
      </button>
      <button className="list-item" onClick={() => move(1)}>
        <span className="grow">Move down</span>
      </button>
      <button className="list-item" onClick={() => confirm('Remove this exercise from today’s workout?') && remove()}>
        <span className="grow" style={{ color: 'var(--bad)' }}>
          Remove from today
        </span>
      </button>
    </div>
  );
}

export function ExercisePicker({
  open,
  title,
  ex,
  suggested,
  onPick,
  onClose
}: {
  open: boolean;
  title: string;
  ex: ExMap;
  suggested: string[];
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const all = Object.values(ex).sort((a, b) => a.name.localeCompare(b.name));
  const ql = q.toLowerCase();
  const filtered = q ? all.filter((e) => e.name.toLowerCase().includes(ql) || e.primary.some((m) => m.includes(ql))) : all;
  const sugg = suggested.map((id) => ex[id]).filter((e) => e && !e.disliked && !e.unavailable);
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <input className="input" placeholder="Search exercises or muscles" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 12 }} />
      {!q && sugg.length > 0 && (
        <>
          <div className="section-title" style={{ marginTop: 0 }}>
            Alternatives
          </div>
          <div className="list">
            {sugg.map((e) => (
              <button key={e.id} className="list-item" onClick={() => onPick(e.id)}>
                <div className="grow">
                  <div className="title">{e.name}</div>
                  <div className="tiny muted">
                    {e.primary.join(', ')} · {e.equipment.join(', ')}
                  </div>
                </div>
              </button>
            ))}
          </div>
          <div className="section-title">All exercises</div>
        </>
      )}
      <div className="list">
        {filtered.slice(0, 200).map((e) => (
          <button key={e.id} className="list-item" onClick={() => onPick(e.id)}>
            <div className="grow">
              <div className="title">
                {e.name} {e.disliked && <span className="pill">disliked</span>}
              </div>
              <div className="tiny muted">
                {e.primary.join(', ')} · {e.equipment.join(', ')}
              </div>
            </div>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

function NoteEditor({ initial, onSave, label }: { initial: string; onSave: (t: string) => void; label?: string }) {
  const [t, setT] = useState(initial);
  return (
    <>
      <label className="field">
        {label && <span>{label}</span>}
        <textarea className="input" value={t} onChange={(e) => setT(e.target.value)} placeholder="How did it feel? Seat height, grip, cues…" />
      </label>
      <button className="btn primary block" onClick={() => onSave(t.trim())}>
        Save
      </button>
    </>
  );
}
