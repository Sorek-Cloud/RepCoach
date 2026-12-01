import { describe, expect, it } from 'vitest';
import { computeRecords, detectSetPRs, e1rm, entryVolume, recordsBefore, sessionVolume, streakWeeks, weightForReps, WEEK, DAY } from './calc';
import { buildLibrary } from './library';
import { applyChanges, diffWorkouts, nextWorkoutId, rollbackTo, type ExMap } from './program';
import { DEFAULT_SETTINGS, seedProgram } from './seed';
import {
  balanceRules,
  buildBlock,
  condenseWorkouts,
  deloadRules,
  isBlocked,
  painAndSkipRules,
  plateauRules,
  progressionRules,
  runCoach,
  scheduleRules,
  staleProposals,
  type CoachInput
} from './coach';
import { generateFakeHistory } from './fakeHistory';
import type { CheckIn, ProgramVersion, Proposal, Session, SessionEntry, SetLog, Settings } from './types';

const ex: ExMap = Object.fromEntries(buildLibrary().map((e) => [e.id, e]));
const NOW = new Date('2026-12-01T12:00:00').getTime();

function version(over: Partial<ProgramVersion> = {}): ProgramVersion {
  return { ...seedProgram(NOW - 2 * WEEK), id: 1, ...over };
}

function sets(weight: number | undefined, reps: number[]): SetLog[] {
  return reps.map((r) => ({ done: true, weight, reps: r }));
}

function session(workoutId: string, daysAgo: number, entries: Partial<SessionEntry>[], extra: Partial<Session> = {}): Session {
  const v = version();
  const w = v.workouts.find((x) => x.id === workoutId)!;
  return {
    id: Math.floor(Math.random() * 1e9),
    programVersionId: 1,
    workoutId,
    workoutName: w.name,
    startedAt: NOW - daysAgo * DAY,
    endedAt: NOW - daysAgo * DAY + 3600_000,
    status: 'done',
    entries: entries.map((e) => {
      const it = w.items.find((i) => i.id === e.itemId)!;
      return { key: it.id, itemId: it.id, exerciseId: it.exerciseId, target: it, sets: [], ...e } as SessionEntry;
    }),
    ...extra
  };
}

function input(over: Partial<CoachInput> = {}): CoachInput {
  return {
    version: version(),
    versions: [version()],
    sessions: [],
    proposals: [],
    checkins: [],
    settings: { ...DEFAULT_SETTINGS },
    ex,
    now: NOW,
    ...over
  };
}

describe('calculations', () => {
  it('computes Epley e1RM and its inverse', () => {
    expect(e1rm(100, 1)).toBe(100);
    expect(e1rm(100, 10)).toBeCloseTo(133.33, 1);
    expect(weightForReps(e1rm(100, 10), 10)).toBeCloseTo(100, 5);
  });

  it('computes volume only from completed sets', () => {
    const entry = { key: 'x', exerciseId: 'db-bench-press', target: {} as never, sets: [...sets(50, [10, 10]), { done: false, weight: 50, reps: 10 }] };
    expect(entryVolume(entry)).toBe(1000);
    expect(sessionVolume({ entries: [entry] } as unknown as Session)).toBe(1000);
  });

  it('detects PRs against history and earlier sets in the session', () => {
    const hist = [session('D', 3, [{ itemId: 'D1', sets: sets(45, [12, 12, 11]) }])];
    const rec = computeRecords(hist, 'db-bench-press');
    expect(rec.heaviest).toBe(45);
    const live: SessionEntry = { key: 'D1', itemId: 'D1', exerciseId: 'db-bench-press', target: {} as never, sets: sets(50, [10, 10]) };
    const prs1 = detectSetPRs(recordsBefore(rec, live, 0), live.sets[0], ex['db-bench-press'], true);
    expect(prs1).toContain('Heaviest weight');
    expect(prs1).toContain('Best est. 1RM');
    // second identical set is not a new PR
    expect(detectSetPRs(recordsBefore(rec, live, 1), live.sets[1], ex['db-bench-press'], true)).toEqual([]);
    // no PRs on the very first time doing an exercise
    expect(detectSetPRs(recordsBefore(rec, live, 0), live.sets[0], ex['db-bench-press'], false)).toEqual([]);
  });

  it('detects most-reps-at-weight PR', () => {
    const rec = computeRecords([session('D', 3, [{ itemId: 'D1', sets: sets(60, [8]) }, ])], 'db-bench-press');
    rec.heaviest = 100; rec.bestE1rm = 999; rec.bestSetVolume = 9999;
    expect(detectSetPRs(rec, { done: true, weight: 60, reps: 9 }, ex['db-bench-press'], true)).toEqual(['Most reps at 60']);
  });

  it('counts weekly streaks', () => {
    const s = [session('A', 1, []), session('A', 8, []), session('A', 15, [])];
    expect(streakWeeks(s, NOW)).toBeGreaterThanOrEqual(2);
  });
});

describe('program versions', () => {
  it('applies changes into a new version without mutating the old one', () => {
    const v = version();
    const next = applyChanges(v, [{ type: 'setWeight', workoutId: 'D', itemId: 'D1', exerciseId: 'db-bench-press', from: 45, to: 50 }], { now: NOW, nextNumber: 2, ex });
    expect(next.workouts[3].items[0].targetWeight).toBe(50);
    expect(v.workouts[3].items[0].targetWeight).toBeUndefined();
    expect(next.number).toBe(2);
    expect(next.changelog[0]).toContain('Dumbbell Bench Press');
  });

  it('swaps exercises and updates superset sets together', () => {
    const v = version();
    const next = applyChanges(
      v,
      [
        { type: 'swap', workoutId: 'A', itemId: 'A1', from: 'barbell-back-squat', to: 'front-squat' },
        { type: 'setSets', workoutId: 'D', itemId: 'D7', exerciseId: 'db-lateral-raise', from: 3, to: 4 }
      ],
      { now: NOW, nextNumber: 2, ex }
    );
    expect(next.workouts[0].items[0].exerciseId).toBe('front-squat');
    expect(next.workouts[3].items.find((i) => i.id === 'D8')!.sets).toBe(4);
  });

  it('rolls back to an earlier version as a new version', () => {
    const v1 = version();
    const v2 = { ...applyChanges(v1, [{ type: 'swap', workoutId: 'A', itemId: 'A1', from: 'barbell-back-squat', to: 'front-squat' }], { now: NOW, nextNumber: 2, ex }), id: 2 };
    const v3 = rollbackTo(v1, { now: NOW + 1, nextNumber: 3 });
    expect(v3.workouts[0].items[0].exerciseId).toBe('barbell-back-squat');
    expect(v3.number).toBe(3);
    expect(v3.source).toBe('rollback');
    expect(v2.workouts[0].items[0].exerciseId).toBe('front-squat');
  });

  it('starts and ends a deload by restoring the saved version', () => {
    const v1 = version();
    const d = { ...applyChanges(v1, [{ type: 'setSets', workoutId: 'A', itemId: 'A1', exerciseId: 'barbell-back-squat', from: 3, to: 2 }, { type: 'startDeload' }], { now: NOW, nextNumber: 2, ex }), id: 2 };
    expect(d.deload?.restoreVersionId).toBe(1);
    const back = applyChanges(d, [{ type: 'endDeload' }], { now: NOW, nextNumber: 3, ex, versions: [v1, d] });
    expect(back.deload).toBeUndefined();
    expect(back.workouts[0].items[0].sets).toBe(3);
  });

  it('picks the next workout in the rotation', () => {
    const v = version();
    expect(nextWorkoutId(v, [])).toBe('A');
    expect(nextWorkoutId(v, [session('B', 1, [])])).toBe('C');
    expect(nextWorkoutId(v, [session('D', 1, [])])).toBe('A');
  });

  it('diffs manual edits', () => {
    const v = version();
    const b = JSON.parse(JSON.stringify(v.workouts));
    b[0].items[0].sets = 4;
    b[0].items.pop();
    expect(diffWorkouts(v.workouts, b, ex).join('\n')).toMatch(/updated \(sets\)[\s\S]*removed DB Goblet Squat to Press/);
  });
});

describe('coach rules', () => {
  it('proposes a weight increase after hitting the top of the range twice', () => {
    const s = [
      session('D', 8, [{ itemId: 'D1', sets: sets(45, [15, 15, 15]) }]),
      session('D', 4, [{ itemId: 'D1', sets: sets(45, [15, 15, 15]) }])
    ];
    const out: Proposal[] = [];
    progressionRules(input({ sessions: s }), out, new Set());
    const p = out.find((x) => x.key === 'inc:D1:50');
    expect(p).toBeDefined();
    expect(p!.status).toBe('pending');
    expect(p!.options[0].changes[0]).toMatchObject({ type: 'setWeight', to: 50 });
  });

  it('uses the big increment for heavy barbell lifts', () => {
    const s = [session('A', 8, [{ itemId: 'A1', sets: sets(135, [15, 15, 15]) }]), session('A', 4, [{ itemId: 'A1', sets: sets(135, [15, 15, 15]) }])];
    const out: Proposal[] = [];
    progressionRules(input({ sessions: s }), out, new Set());
    expect(out.find((p) => p.key === 'inc:A1:145')).toBeDefined();
  });

  it('does not propose an increase after only one good session', () => {
    const s = [session('D', 8, [{ itemId: 'D1', sets: sets(45, [15, 13, 12]) }]), session('D', 4, [{ itemId: 'D1', sets: sets(45, [15, 15, 15]) }])];
    const out: Proposal[] = [];
    progressionRules(input({ sessions: s }), out, new Set());
    expect(out.find((p) => p.kind === 'increase' && p.key.includes('D1'))).toBeUndefined();
  });

  it('proposes more reps for bodyweight work', () => {
    const s = [session('B', 8, [{ itemId: 'B4', sets: sets(undefined, [20, 20, 20]) }]), session('B', 4, [{ itemId: 'B4', sets: sets(undefined, [21, 20, 20]) }])];
    const out: Proposal[] = [];
    progressionRules(input({ sessions: s }), out, new Set());
    expect(out.find((p) => p.key === 'bwreps:B4:22')).toBeDefined();
  });

  it('proposes longer intervals when all rounds are completed', () => {
    const done = Array.from({ length: 4 }, () => ({ done: true, durationSec: 30 }));
    const s = [session('B', 8, [{ itemId: 'B7', sets: done }]), session('B', 4, [{ itemId: 'B7', sets: done }])];
    const out: Proposal[] = [];
    progressionRules(input({ sessions: s }), out, new Set());
    expect(out.find((p) => p.key === 'work:B7:35')).toBeDefined();
  });

  it('proposes dropping weight when struggling, with a keep option', () => {
    const s = [session('C', 8, [{ itemId: 'C1', sets: sets(225, [10, 9, 8]) }]), session('C', 4, [{ itemId: 'C1', sets: sets(225, [10, 9, 7]) }])];
    const out: Proposal[] = [];
    progressionRules(input({ sessions: s }), out, new Set());
    const p = out.find((x) => x.kind === 'struggle');
    expect(p).toBeDefined();
    expect(p!.options).toHaveLength(2);
    expect(p!.options[0].changes[0]).toMatchObject({ type: 'setWeight', to: 205 });
  });

  it('detects a plateau and offers swap / rep change / extra set', () => {
    const s = [12, 9, 6, 3].map((d) => session('B', d, [{ itemId: 'B2', sets: sets(115, [13, 12, 12]) }]));
    const out: Proposal[] = [];
    plateauRules(input({ sessions: s }), out, new Set(), { pain: [], unavailable: [] });
    const p = out.find((x) => x.kind === 'plateau');
    expect(p).toBeDefined();
    expect(p!.options.map((o) => o.label).join('|')).toMatch(/Swap to .*\|Go heavier.*\|Add a set/);
  });

  it('does not flag a plateau while improving', () => {
    const s = [12, 9, 6, 3].map((d, i) => session('B', d, [{ itemId: 'B2', sets: sets(115 + i * 5, [13, 12, 12]) }]));
    const out: Proposal[] = [];
    plateauRules(input({ sessions: s }), out, new Set(), { pain: [], unavailable: [] });
    expect(out).toHaveLength(0);
  });

  it('suggests a joint-friendly swap after a pain flag', () => {
    const s = [session('B', 3, [{ itemId: 'B4', sets: sets(undefined, [15, 15, 15]), pain: true }])];
    const out: Proposal[] = [];
    painAndSkipRules(input({ sessions: s }), out, new Set(), { pain: [], unavailable: [] });
    const p = out.find((x) => x.kind === 'pain');
    expect(p).toBeDefined();
    expect(p!.options[0].changes[0]).toMatchObject({ type: 'swap', from: 'bench-dip' });
    // never suggests an exercise already in the program
    const to = (p!.options[0].changes[0] as { to: string }).to;
    expect(to).not.toBe('rope-tricep-extension');
  });

  it('suggests swaps away from check-in pain areas', () => {
    const checkin: CheckIn = { date: NOW - DAY, energy: 4, pain: ['knee'], unavailable: [], goal: 'muscle', daysAvailable: 4 };
    const out: Proposal[] = [];
    painAndSkipRules(input({ checkins: [checkin] }), out, new Set(), { pain: ['knee'], unavailable: [], checkin });
    const lunge = out.find((p) => p.options[0].changes.some((c) => c.type === 'swap' && c.from === 'db-walking-lunge'));
    // all lunge alternatives load the knee, so none should be offered
    expect(lunge).toBeUndefined();
    // every leg extension alternative loads the knee, so it offers lighter work instead
    const legExt = out.find((p) => p.key === 'painlight:A4');
    expect(legExt).toBeDefined();
    // calf raises don't load the knee, so they are left alone
    expect(out.find((p) => p.options[0].changes.some((c) => 'itemId' in c && c.itemId === 'A5'))).toBeUndefined();
  });

  it('suggests replacing an exercise skipped 2 of the last 3 times', () => {
    const s = [9, 6, 3].map((d, i) =>
      session('A', d, [{ itemId: 'A4', skipped: i !== 1, sets: i !== 1 ? [{ done: false }] : sets(70, [12, 12, 12]) }])
    );
    const out: Proposal[] = [];
    painAndSkipRules(input({ sessions: s }), out, new Set(), { pain: [], unavailable: [] });
    expect(out.find((p) => p.kind === 'skip')).toBeDefined();
  });

  it('never suggests a disliked exercise', () => {
    const local: ExMap = JSON.parse(JSON.stringify(ex));
    for (const id of local['bench-dip'].alternatives) local[id].disliked = true;
    const s = [session('B', 3, [{ itemId: 'B4', sets: sets(undefined, [15]), pain: true }])];
    const out: Proposal[] = [];
    painAndSkipRules(input({ sessions: s, ex: local }), out, new Set(), { pain: [], unavailable: [] });
    expect(out.some((p) => p.options.some((o) => o.changes.some((c) => c.type === 'swap')))).toBe(false);
    expect(out[0].key).toBe('painlight:B4');
  });

  it('proposes a calendar deload when no block is due', () => {
    const v = version({ blockStart: NOW - 2 * WEEK });
    const s = [session('A', 50, []), session('B', 1, [])];
    const out: Proposal[] = [];
    deloadRules(input({ version: v, sessions: s }), out, {});
    expect(out.find((x) => x.kind === 'deload')?.reason).toMatch(/7 weeks without a deload/);
  });

  it('proposes a deload on high effort and ends it after a week', () => {
    const s = [session('A', 1, [], { rpe: 10 }), session('B', 3, [], { rpe: 9 })];
    const out: Proposal[] = [];
    deloadRules(input({ sessions: s }), out, {});
    const p = out.find((x) => x.kind === 'deload');
    expect(p).toBeDefined();
    expect(p!.options[0].changes.at(-1)).toEqual({ type: 'startDeload' });

    const v = version({ id: 2, deload: { start: NOW - 8 * DAY, restoreVersionId: 1 } });
    const out2: Proposal[] = [];
    deloadRules(input({ version: v, sessions: s }), out2, {});
    expect(out2[0].kind).toBe('endDeload');
  });

  it('builds a new block: main lifts change reps, a third of accessories swap, finishers rotate', () => {
    const v = version({ blockStart: NOW - 7 * WEEK });
    const { changes, phase } = buildBlock(input({ version: v }), { pain: [], unavailable: [] });
    expect(phase.name).toBe('Strength');
    expect(changes[0]).toMatchObject({ type: 'startBlock', blockNumber: 2, phase: 1 });
    const reps = changes.filter((c) => c.type === 'setReps');
    expect(reps.length).toBeGreaterThanOrEqual(6);
    expect(reps.every((c) => c.type === 'setReps' && c.toMin === 6 && c.toMax === 10)).toBe(true);
    const swaps = changes.filter((c) => c.type === 'swap');
    const finisherSwaps = swaps.filter((c) => c.type === 'swap' && ex[c.from].type === 'interval');
    expect(finisherSwaps).toHaveLength(4);
    const accessorySwaps = swaps.length - finisherSwaps.length;
    expect(accessorySwaps).toBeGreaterThanOrEqual(3);
    expect(accessorySwaps).toBeLessThanOrEqual(6);
    // no duplicate exercises after applying
    const next = applyChanges(v, changes, { now: NOW, nextNumber: 2, ex });
    const ids = next.workouts.flatMap((w) => w.items.map((i) => i.exerciseId));
    expect(new Set(ids).size).toBe(ids.length);
    expect(next.blockNumber).toBe(2);
  });

  it('flags a neglected muscle group', () => {
    // three weeks of upper body only
    const s = Array.from({ length: 9 }, (_, i) => session(i % 2 ? 'B' : 'D', 2 + i * 2.2, [
      { itemId: i % 2 ? 'B1' : 'D1', sets: sets(45, [12, 12, 12]) },
      { itemId: i % 2 ? 'B2' : 'D4', sets: sets(45, [12, 12, 12]) },
      { itemId: i % 2 ? 'B3' : 'D3', sets: sets(30, [12, 12, 12]) },
      { itemId: i % 2 ? 'B6' : 'D5', sets: sets(25, [12, 12, 12]) },
      { itemId: i % 2 ? 'B4' : 'D6', sets: sets(40, [12, 12, 12]) }
    ]));
    s.push(session('A', 25, [{ itemId: 'A1', sets: sets(135, [12]) }]));
    const out: Proposal[] = [];
    balanceRules(input({ sessions: s }), out, new Set());
    expect(out.some((p) => p.key === 'balance:quads')).toBe(true);
  });

  it('condenses a 4-day rotation into 3 days when check-in says 3 days', () => {
    const checkin: CheckIn = { date: NOW - DAY, energy: 4, pain: [], unavailable: [], goal: 'muscle', daysAvailable: 3 };
    const out: Proposal[] = [];
    scheduleRules(input({ checkins: [checkin] }), out, { checkin });
    expect(out[0].kind).toBe('schedule');
    const c = condenseWorkouts(version(), ex)!;
    expect(c.rotation).toHaveLength(3);
    expect(c.workouts.some((w) => w.id === 'BD')).toBe(true);
  });
});

describe('approval memory', () => {
  const settings: Settings = { ...DEFAULT_SETTINGS };
  const base: Proposal = { key: 'inc:D1:50', kind: 'increase', title: '', reason: '', workouts: [], options: [], status: 'rejected', createdAt: NOW - 5 * DAY, resolvedAt: NOW - 5 * DAY, baseVersionId: 1 };

  it('does not re-suggest a rejected change within the cooldown', () => {
    expect(isBlocked('inc:D1:50', [base], settings, NOW)).toBe(true);
    expect(isBlocked('inc:D1:50', [{ ...base, resolvedAt: NOW - 30 * DAY }], settings, NOW)).toBe(false);
  });

  it('allows re-asking when the data changed significantly', () => {
    expect(isBlocked('k', [{ ...base, key: 'k', signal: 100 }], settings, NOW, 105)).toBe(true);
    expect(isBlocked('k', [{ ...base, key: 'k', signal: 100 }], settings, NOW, 111)).toBe(false);
  });

  it('blocks duplicates of pending or snoozed proposals', () => {
    expect(isBlocked('inc:D1:50', [{ ...base, status: 'pending' }], settings, NOW)).toBe(true);
    expect(isBlocked('inc:D1:50', [{ ...base, status: 'snoozed' }], settings, NOW)).toBe(true);
  });

  it('runCoach skips a rejected proposal and wakes snoozed ones', () => {
    const s = [session('D', 8, [{ itemId: 'D1', sets: sets(45, [15, 15, 15]) }]), session('D', 4, [{ itemId: 'D1', sets: sets(45, [15, 15, 15]) }])];
    const first = runCoach(input({ sessions: s }));
    expect(first.create.some((p) => p.key === 'inc:D1:50')).toBe(true);
    const second = runCoach(input({ sessions: s, proposals: [{ ...base, id: 7 }] }));
    expect(second.create.some((p) => p.key === 'inc:D1:50')).toBe(false);
    const snoozed = runCoach(input({ sessions: s, proposals: [{ ...base, id: 8, status: 'snoozed', snoozeUntil: NOW - 1 }] }));
    expect(snoozed.wake).toEqual([8]);
  });

  it('marks proposals stale when the program changed underneath them', () => {
    const v = applyChanges(version(), [{ type: 'swap', workoutId: 'D', itemId: 'D1', from: 'db-bench-press', to: 'barbell-bench-press' }], { now: NOW, nextNumber: 2, ex });
    const p: Proposal = { ...base, id: 3, status: 'pending', options: [{ label: '', changes: [{ type: 'setWeight', workoutId: 'D', itemId: 'D1', exerciseId: 'db-bench-press', to: 50 }] }] };
    expect(staleProposals({ ...v, id: 2 }, [p])).toEqual([3]);
  });
});

describe('fake history', () => {
  it('generates 12 weeks that trigger a range of proposals', () => {
    const v = version({ blockStart: NOW - 13 * WEEK, createdAt: NOW - 13 * WEEK });
    const sessions = generateFakeHistory(v, ex, NOW).map((s, i) => ({ ...s, id: i + 1 }));
    expect(sessions.length).toBe(48);
    const res = runCoach(input({ version: v, versions: [v], sessions }));
    const kinds = new Set(res.create.map((p) => p.kind));
    expect(kinds.has('block')).toBe(true);
    expect(kinds.has('deload')).toBe(false); // calendar deload is folded into the new block
    expect(kinds.has('pain')).toBe(true);
    expect(kinds.has('skip')).toBe(true);
    expect(kinds.has('increase')).toBe(true);
  });
});
