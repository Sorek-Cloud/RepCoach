import { useEffect, useRef, useState } from 'react';
import { clock } from '../../domain/calc';
import { beep, doneChime } from '../audio';

interface Phase {
  kind: 'ready' | 'work' | 'rest';
  round: number;
  sec: number;
}

function buildPhases(rounds: number, workSec: number, offSec: number, startRound: number): Phase[] {
  const out: Phase[] = [{ kind: 'ready', round: startRound, sec: 5 }];
  for (let r = startRound; r < rounds; r++) {
    out.push({ kind: 'work', round: r, sec: workSec });
    if (r < rounds - 1 && offSec > 0) out.push({ kind: 'rest', round: r, sec: offSec });
  }
  return out;
}

/** Full-screen work/rest interval timer. Time is computed from timestamps so it survives the phone sleeping. */
export function IntervalTimer({
  name,
  rounds,
  workSec,
  offSec,
  startRound,
  onRoundDone,
  onClose
}: {
  name: string;
  rounds: number;
  workSec: number;
  offSec: number;
  startRound: number;
  onRoundDone: (round: number) => void;
  onClose: () => void;
}) {
  const [phases] = useState(() => buildPhases(rounds, workSec, offSec, Math.min(startRound, rounds - 1)));
  const [idx, setIdx] = useState(0);
  const [endsAt, setEndsAt] = useState(() => Date.now() + phases[0].sec * 1000);
  const [paused, setPaused] = useState<number | null>(null); // ms remaining when paused
  const [now, setNow] = useState(Date.now());
  const [finished, setFinished] = useState(false);
  const cued = useRef(-1);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, []);

  const phase = phases[idx];
  const remainingMs = paused ?? endsAt - now;

  const advance = (completed: boolean) => {
    if (phase.kind === 'work' && completed) onRoundDone(phase.round);
    const next = idx + 1;
    cued.current = -1;
    if (next >= phases.length) {
      setFinished(true);
      doneChime();
      return;
    }
    setIdx(next);
    setEndsAt(Date.now() + phases[next].sec * 1000);
    beep(phases[next].kind === 'work' ? 1046 : 523, 350);
  };

  useEffect(() => {
    if (finished || paused !== null) return;
    const left = Math.ceil(remainingMs / 1000);
    if (left <= 3 && left > 0 && cued.current !== left) {
      cued.current = left;
      beep(784, 120);
    }
    if (remainingMs <= 0) advance(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);

  const label = finished ? 'DONE' : phase.kind === 'ready' ? 'GET READY' : phase.kind === 'work' ? 'WORK' : 'REST';
  const cls = finished ? 'setrest' : phase.kind === 'work' ? 'work' : phase.kind === 'rest' ? 'rest' : 'setrest';
  const color = phase.kind === 'work' ? 'var(--good)' : phase.kind === 'rest' ? 'var(--info)' : 'var(--text)';

  return (
    <div className="overlay">
      <div className="row between">
        <div>
          <div className="tiny muted">INTERVALS</div>
          <div style={{ fontWeight: 700, fontSize: 18 }}>{name}</div>
        </div>
        <button className="btn sm" onClick={onClose}>
          {finished ? 'Done' : 'Close'}
        </button>
      </div>
      <div className={`interval-face ${cls}`}>
        <div className="interval-phase" style={{ color }}>
          {label}
        </div>
        <div className="interval-time">{finished ? '✓' : clock(remainingMs / 1000)}</div>
        <div className="muted" style={{ fontSize: 18 }}>
          {finished ? `${rounds} rounds complete` : `Round ${phase.round + 1} of ${rounds}`}
        </div>
        <div className="small faint" style={{ marginTop: 6 }}>
          {workSec}s on / {offSec}s off
        </div>
      </div>
      {!finished && (
        <div className="btn-row">
          <button
            className="btn big"
            onClick={() => {
              if (paused !== null) {
                setEndsAt(Date.now() + paused);
                setPaused(null);
              } else setPaused(Math.max(0, endsAt - Date.now()));
            }}
          >
            {paused !== null ? 'Resume' : 'Pause'}
          </button>
          <button className="btn big" onClick={() => advance(true)}>
            Skip ›
          </button>
        </div>
      )}
      {finished && (
        <button className="btn primary big block" onClick={onClose}>
          Back to workout
        </button>
      )}
    </div>
  );
}
