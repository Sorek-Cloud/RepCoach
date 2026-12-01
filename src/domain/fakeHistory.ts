import { DAY, WEEK, startOfWeek } from './calc';
import type { ExMap } from './program';
import type { ProgramVersion, Session, SessionEntry, SetLog } from './types';

const START: Record<string, number> = {
  'barbell-back-squat': 135,
  'db-walking-lunge': 25,
  'seated-leg-press': 180,
  'leg-extension': 70,
  'db-calf-raise': 40,
  'db-incline-bench': 40,
  'barbell-row': 95,
  'db-shoulder-press': 35,
  'face-pull': 40,
  'db-hammer-curl': 25,
  'barbell-deadlift': 185,
  'db-step-up': 25,
  'barbell-hip-thrust': 135,
  'lying-ham-curl': 60,
  'db-bench-press': 45,
  'db-arnold-press': 30,
  'chest-supported-db-row': 40,
  'db-bicep-curl': 25,
  'rope-tricep-extension': 40,
  'db-lateral-raise': 15,
  'db-front-raise': 15
};

const BODYWEIGHT_START: Record<string, number> = {
  'ab-wheel-rollout': 12,
  'bench-dip': 16,
  'decline-situp': 15,
  'hanging-leg-raise': 10,
  'pull-up': 7
};

/** Small deterministic RNG so fake data is the same every time. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/**
 * Generates `weeks` of realistic history that exercises every coach rule:
 * steady progress, a plateau, a lift that's struggling, lifts ready to go up,
 * a pain flag, a repeatedly skipped exercise, and enough time for a new block.
 */
export function generateFakeHistory(version: ProgramVersion, ex: ExMap, now = Date.now(), weeks = 12): Session[] {
  const rand = rng(42);
  const sessions: Session[] = [];
  const firstWeek = startOfWeek(now) - weeks * WEEK;
  const dayOffsets = [0, 1, 3, 4]; // Mon, Tue, Thu, Fri
  const state = new Map<string, { w: number; cap: number; n: number }>();
  let rot = 0;

  const PLATEAU = new Set(['barbell-row', 'db-shoulder-press']);
  const READY = new Set(['db-bench-press', 'db-hammer-curl', 'lying-ham-curl']);
  const total = weeks * dayOffsets.length;
  let count = 0;

  for (let wk = 0; wk < weeks; wk++) {
    for (const off of dayOffsets) {
      const startedAt = firstWeek + wk * WEEK + off * DAY + 17.5 * 3600_000 + Math.floor(rand() * 1800_000);
      if (startedAt > now - 3600_000) continue;
      count++;
      const wid = version.rotation[rot % version.rotation.length];
      rot++;
      const tpl = version.workouts.find((w) => w.id === wid)!;
      const sessionsLeftForWorkout = Math.floor((total - count) / version.rotation.length);
      const entries: SessionEntry[] = tpl.items.map((it) => {
        const e = ex[it.exerciseId];
        const entry: SessionEntry = { key: it.id, itemId: it.id, exerciseId: it.exerciseId, target: { ...it }, sets: [] };
        if (it.exerciseId === 'leg-extension' && sessionsLeftForWorkout < 3 && sessionsLeftForWorkout !== 1) {
          entry.skipped = true;
          entry.sets = Array.from({ length: it.sets }, () => ({ done: false }));
          return entry;
        }
        if (e?.type === 'interval') {
          entry.sets = Array.from({ length: it.sets }, () => ({ done: true, durationSec: it.workSec ?? 30 }));
          return entry;
        }
        const st = state.get(it.id) ?? { w: START[it.exerciseId] ?? 0, cap: 0, n: 0 };
        if (!st.cap) {
          const base = e?.type === 'bodyweight' ? BODYWEIGHT_START[it.exerciseId] ?? 10 : st.w * (1 + ((it.repMin ?? 10) + 1) / 30);
          st.cap = base;
        }
        st.n++;
        const growth = PLATEAU.has(it.exerciseId) && st.n > 5 ? 0 : 0.015;
        st.cap *= 1 + growth;

        const sets: SetLog[] = [];
        for (let i = 0; i < it.sets; i++) {
          let reps: number;
          if (e?.type === 'bodyweight') {
            reps = Math.max(1, Math.floor(st.cap) - i + (rand() < 0.3 ? 1 : 0));
          } else {
            const ideal = 30 * (st.cap / st.w - 1);
            reps = Math.max(1, Math.floor(ideal) - i);
            if (PLATEAU.has(it.exerciseId) && st.n > 5) reps = Math.floor(30 * (st.cap / st.w - 1)) - i;
          }
          if (it.repMax && reps > it.repMax + 2) reps = it.repMax + 2;
          sets.push({ done: true, weight: e?.type === 'weight' ? st.w : undefined, reps });
        }

        // Scenario overrides near the end of the history
        if (READY.has(it.exerciseId) && sessionsLeftForWorkout < 2) {
          sets.forEach((s) => (s.reps = it.repMax));
        } else if (it.exerciseId === 'barbell-deadlift' && sessionsLeftForWorkout < 2) {
          sets.forEach((s, i) => (s.reps = (it.repMin ?? 12) - 2 - i));
        } else if (e?.type === 'weight' && it.repMax && sets.every((s) => (s.reps ?? 0) >= it.repMax!) && !(READY.has(it.exerciseId) && sessionsLeftForWorkout < 3)) {
          // the simulated lifter moves up after hitting the top of the range
          st.w += e.bigLift ? 10 : 5;
        }
        if (it.exerciseId === 'bench-dip' && sessionsLeftForWorkout === 0) entry.pain = true;
        entry.sets = sets;
        state.set(it.id, st);
        return entry;
      });
      const durationMin = 50 + Math.floor(rand() * 20);
      sessions.push({
        programVersionId: version.id!,
        workoutId: wid,
        workoutName: tpl.name,
        startedAt,
        endedAt: startedAt + durationMin * 60_000,
        status: 'done',
        entries,
        rpe: 6 + Math.floor(rand() * 3)
      });
    }
  }
  return sessions;
}
