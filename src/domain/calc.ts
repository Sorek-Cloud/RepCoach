import type { Exercise, Session, SessionEntry, SetLog } from './types';

export const DAY = 86_400_000;
export const WEEK = 7 * DAY;

/** Epley estimated one-rep max. */
export function e1rm(weight: number, reps: number): number {
  if (!weight || !reps) return 0;
  if (reps === 1) return weight;
  return weight * (1 + reps / 30);
}

/** Weight you could lift for `reps` given an estimated 1RM (inverse Epley). */
export function weightForReps(oneRm: number, reps: number): number {
  return oneRm / (1 + reps / 30);
}

export function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}

export function doneSets(entry: SessionEntry): SetLog[] {
  return entry.sets.filter((s) => s.done);
}

export function setVolume(s: SetLog): number {
  return s.done && s.weight && s.reps ? s.weight * s.reps : 0;
}

export function entryVolume(entry: SessionEntry): number {
  return doneSets(entry).reduce((a, s) => a + setVolume(s), 0);
}

export function sessionVolume(session: Session): number {
  return session.entries.reduce((a, e) => a + entryVolume(e), 0);
}

export function entryBestE1rm(entry: SessionEntry): number {
  return Math.max(0, ...doneSets(entry).map((s) => e1rm(s.weight ?? 0, s.reps ?? 0)));
}

export function entryTopWeight(entry: SessionEntry): number {
  return Math.max(0, ...doneSets(entry).map((s) => s.weight ?? 0));
}

export function entryReps(entry: SessionEntry): number {
  return doneSets(entry).reduce((a, s) => a + (s.reps ?? 0), 0);
}

export interface ExerciseRecords {
  heaviest: number;
  bestE1rm: number;
  bestSetVolume: number;
  bestSessionVolume: number;
  mostReps: number;
  /** weight -> most reps achieved at that weight */
  repsAtWeight: Record<number, number>;
}

export function emptyRecords(): ExerciseRecords {
  return { heaviest: 0, bestE1rm: 0, bestSetVolume: 0, bestSessionVolume: 0, mostReps: 0, repsAtWeight: {} };
}

/** Records for one exercise, from finished sessions only. */
export function computeRecords(sessions: Session[], exerciseId: string, excludeSessionId?: number): ExerciseRecords {
  const r = emptyRecords();
  for (const s of sessions) {
    if (s.status !== 'done' || s.id === excludeSessionId) continue;
    for (const e of s.entries) {
      if (e.exerciseId !== exerciseId || e.skipped) continue;
      absorbEntry(r, e);
    }
  }
  return r;
}

export function absorbEntry(r: ExerciseRecords, e: SessionEntry) {
  r.bestSessionVolume = Math.max(r.bestSessionVolume, entryVolume(e));
  for (const s of doneSets(e)) absorbSet(r, s);
}

function absorbSet(r: ExerciseRecords, s: SetLog) {
  const w = s.weight ?? 0;
  const reps = s.reps ?? 0;
  r.heaviest = Math.max(r.heaviest, w);
  r.bestE1rm = Math.max(r.bestE1rm, e1rm(w, reps));
  r.bestSetVolume = Math.max(r.bestSetVolume, w * reps);
  r.mostReps = Math.max(r.mostReps, reps);
  r.repsAtWeight[w] = Math.max(r.repsAtWeight[w] ?? 0, reps);
}

/**
 * Which records a set beats. `prior` must reflect history plus any sets
 * already completed earlier in the current session.
 */
export function detectSetPRs(prior: ExerciseRecords, s: SetLog, ex: Exercise | undefined, hasHistory: boolean): string[] {
  if (!s.done || !hasHistory) return [];
  const w = s.weight ?? 0;
  const reps = s.reps ?? 0;
  if (!reps) return [];
  const prs: string[] = [];
  const weighted = w > 0 && ex?.type !== 'interval';
  if (weighted) {
    if (w > prior.heaviest) prs.push('Heaviest weight');
    if (e1rm(w, reps) > prior.bestE1rm + 0.01) prs.push('Best est. 1RM');
    if (w * reps > prior.bestSetVolume) prs.push('Best set volume');
    if (prior.repsAtWeight[w] !== undefined && reps > prior.repsAtWeight[w]) prs.push(`Most reps at ${w}`);
  } else if (ex?.type === 'bodyweight' && reps > prior.mostReps) {
    prs.push('Most reps');
  }
  return prs;
}

/** Records with live sets from the current session folded in, up to (not including) a given set. */
export function recordsBefore(history: ExerciseRecords, entry: SessionEntry, setIndex: number): ExerciseRecords {
  const r: ExerciseRecords = { ...history, repsAtWeight: { ...history.repsAtWeight } };
  entry.sets.slice(0, setIndex).forEach((s) => {
    if (s.done) absorbSet(r, s);
  });
  return r;
}

export function hasHistory(sessions: Session[], exerciseId: string, excludeSessionId?: number): boolean {
  return sessions.some(
    (s) => s.status === 'done' && s.id !== excludeSessionId && s.entries.some((e) => e.exerciseId === exerciseId && !e.skipped && doneSets(e).length)
  );
}

/** Finished entries for an exercise, oldest first. */
export function exerciseHistory(sessions: Session[], exerciseId: string): { session: Session; entry: SessionEntry }[] {
  const out: { session: Session; entry: SessionEntry }[] = [];
  for (const s of [...sessions].sort((a, b) => a.startedAt - b.startedAt)) {
    if (s.status !== 'done') continue;
    for (const e of s.entries) if (e.exerciseId === exerciseId && !e.skipped && doneSets(e).length) out.push({ session: s, entry: e });
  }
  return out;
}

export function lastEntry(sessions: Session[], exerciseId: string, excludeSessionId?: number): SessionEntry | undefined {
  const h = exerciseHistory(
    sessions.filter((s) => s.id !== excludeSessionId),
    exerciseId
  );
  return h.length ? h[h.length - 1].entry : undefined;
}

export function formatSets(entry: SessionEntry | undefined, unit: string): string {
  if (!entry) return '';
  return doneSets(entry)
    .map((s) => {
      if (s.durationSec && !s.reps) return `${s.durationSec}s`;
      if (s.weight) return `${s.weight}×${s.reps ?? 0}`;
      return `${s.reps ?? 0} reps`;
    })
    .join(', ')
    .concat(doneSets(entry).some((s) => s.weight) ? ` ${unit}` : '');
}

export function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function startOfWeek(t: number): number {
  const d = new Date(startOfDay(t));
  const day = d.getDay(); // Monday-based weeks
  const diff = (day + 6) % 7;
  d.setDate(d.getDate() - diff);
  return d.getTime();
}

export function streakWeeks(sessions: Session[], now = Date.now()): number {
  const weeks = new Set(sessions.filter((s) => s.status === 'done').map((s) => startOfWeek(s.startedAt)));
  let count = 0;
  let w = startOfWeek(now);
  if (!weeks.has(w)) w -= WEEK; // current week not yet trained: count from last week
  while (weeks.has(w)) {
    count++;
    w -= WEEK;
  }
  return count;
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s.toString().padStart(2, '0')}s`;
  return `${s}s`;
}

export function clock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;
}

export function formatNumber(n: number): string {
  return Math.round(n).toLocaleString();
}
