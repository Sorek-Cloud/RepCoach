import { describe, expect, it } from 'vitest';
import { buildLibrary } from './library';
import { applyChanges, type ExMap } from './program';
import { DEFAULT_SETTINGS, seedProgram } from './seed';
import { staleProposals } from './coach';
import { WEEK } from './calc';
import { bodySummary, buildTrainerProposal, demoVideoUrl, programSummary, sanitizeAssistantContent, weeklyTrend } from './trainer';
import type { ProgramVersion } from './types';

const NOW = new Date('2026-12-01T12:00:00').getTime();
const baseEx: ExMap = Object.fromEntries(buildLibrary().map((e) => [e.id, e]));
const v = (): ProgramVersion => ({ ...seedProgram(NOW - 2 * WEEK), id: 1 });
const itemOf = (version: ProgramVersion, workoutId: string, exerciseId: string) => version.workouts.find((w) => w.id === workoutId)!.items.find((i) => i.exerciseId === exerciseId)!;

describe('trainer proposals', () => {
  it('turns a valid weight change into a pending proposal without touching the program', () => {
    const version = v();
    const before = JSON.stringify(version);
    const squat = itemOf(version, 'A', 'barbell-back-squat');
    const r = buildTrainerProposal(version, baseEx, { title: 'Squat up', reason: 'Hit 15s twice.', changes: [{ type: 'set_weight', workout_id: 'A', item_id: squat.id, weight: 155 }] }, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.proposal.status).toBe('pending');
    expect(r.proposal.kind).toBe('trainer');
    expect(r.proposal.options[0].changes[0]).toMatchObject({ type: 'setWeight', itemId: squat.id, to: 155 });
    expect(JSON.stringify(version)).toBe(before);
    // Only when accepted does it apply.
    const next = applyChanges(version, r.proposal.options[0].changes, { now: NOW, nextNumber: 2, source: 'coach', versions: [version], ex: baseEx, unit: 'lb' });
    expect(itemOf(next, 'A', 'barbell-back-squat').targetWeight).toBe(155);
  });

  it('rejects unknown items, bad ranges and disliked exercises with a helpful error', () => {
    const version = v();
    const squat = itemOf(version, 'A', 'barbell-back-squat');
    const bad = (changes: Parameters<typeof buildTrainerProposal>[2]['changes'], ex = baseEx) => buildTrainerProposal(version, ex, { title: 't', reason: 'r', changes }, NOW);

    const unknown = bad([{ type: 'set_sets', workout_id: 'A', item_id: 'nope', sets: 4 }]);
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.error).toMatch(/item_id/);

    expect(bad([{ type: 'set_reps', workout_id: 'A', item_id: squat.id, rep_min: 12, rep_max: 8 }]).ok).toBe(false);
    expect(bad([{ type: 'set_weight', workout_id: 'Z', item_id: squat.id, weight: 100 }]).ok).toBe(false);

    const disliked: ExMap = { ...baseEx, 'front-squat': { ...baseEx['front-squat'], disliked: true } };
    const swap = bad([{ type: 'swap_exercise', workout_id: 'A', item_id: squat.id, exercise_id: 'front-squat' }], disliked);
    expect(swap.ok).toBe(false);
    if (!swap.ok) expect(swap.error).toMatch(/disliked/);

    const timed = itemOf(version, 'A', 'goblet-squat-press');
    expect(bad([{ type: 'set_weight', workout_id: 'A', item_id: timed.id, weight: 30 }]).ok).toBe(false);
    expect(bad([{ type: 'set_work', workout_id: 'A', item_id: timed.id, work_sec: 40 }]).ok).toBe(true);
  });

  it('adds a new exercise only once, before the finisher', () => {
    const version = v();
    const dup = buildTrainerProposal(version, baseEx, { title: 't', reason: 'r', changes: [{ type: 'add_exercise', workout_id: 'A', exercise_id: 'barbell-back-squat', sets: 3, rep_min: 8, rep_max: 10 }] }, NOW);
    expect(dup.ok).toBe(false);
    const ok = buildTrainerProposal(version, baseEx, { title: 'Add RDL', reason: 'Hamstrings', changes: [{ type: 'add_exercise', workout_id: 'A', exercise_id: 'dead-bug', sets: 3, rep_min: 10, rep_max: 12 }] }, NOW);
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    const next = applyChanges(version, ok.proposal.options[0].changes, { now: NOW, nextNumber: 2, source: 'coach', versions: [version], ex: baseEx, unit: 'lb' });
    const items = next.workouts.find((w) => w.id === 'A')!.items;
    expect(items.findIndex((i) => i.exerciseId === 'dead-bug')).toBe(items.findIndex((i) => i.workSec) - 1);
  });

  it('goes stale when the targeted item changes', () => {
    const version = v();
    const squat = itemOf(version, 'A', 'barbell-back-squat');
    const r = buildTrainerProposal(version, baseEx, { title: 't', reason: 'r', changes: [{ type: 'set_sets', workout_id: 'A', item_id: squat.id, sets: 4 }] }, NOW);
    if (!r.ok) throw new Error(r.error);
    const p = { ...r.proposal, id: 9 };
    expect(staleProposals(version, [p])).toEqual([]);
    const swapped = applyChanges(version, [{ type: 'swap', workoutId: 'A', itemId: squat.id, from: 'barbell-back-squat', to: 'front-squat' }], { now: NOW, nextNumber: 2, source: 'manual', versions: [version], ex: baseEx, unit: 'lb' });
    expect(staleProposals(swapped, [p])).toEqual([9]);
  });
});

describe('trainer lookups', () => {
  it('lists program items with the ids the trainer needs', () => {
    const s = programSummary(v(), baseEx, 'lb');
    const a = s.workouts.find((w) => w.workout_id === 'A')!;
    expect(a.items[0]).toMatchObject({ exercise_id: 'barbell-back-squat', sets: 3, reps: '12–15' });
    expect(a.items[0].item_id).toBeTruthy();
  });

  it('reports body-weight trend and progress to goal', () => {
    const metrics = Array.from({ length: 6 }, (_, i) => ({ date: NOW - (5 - i) * WEEK, weight: 200 - i, measurements: {} }));
    expect(weeklyTrend(metrics.map((m) => ({ date: m.date, weight: m.weight })))).toBeCloseTo(-1, 5);
    const s = bodySummary(metrics, { ...DEFAULT_SETTINGS, goalWeight: 185, goalDate: NOW + 10 * WEEK }, [], NOW);
    expect(s.body_weight).toMatchObject({ latest: 195, change_per_week_8wk: -1 });
    expect(s.weight_goal).toMatchObject({ goal_weight: 185, to_go: -10, needed_per_week: -1, on_track: true });
    expect(bodySummary([], DEFAULT_SETTINGS, [], NOW).weight_goal).toMatch(/not set/);
  });
});

describe('trainer API helpers', () => {
  it('drops pre-fallback thinking and tool calls, keeping text and the fallback block', () => {
    const blocks = [{ type: 'thinking' }, { type: 'text' }, { type: 'tool_use' }, { type: 'fallback' }, { type: 'thinking' }, { type: 'tool_use' }];
    expect(sanitizeAssistantContent(blocks).map((b) => b.type)).toEqual(['text', 'fallback', 'thinking', 'tool_use']);
    const plain = [{ type: 'thinking' }, { type: 'text' }];
    expect(sanitizeAssistantContent(plain)).toBe(plain);
  });

  it('builds a demo search link', () => {
    expect(demoVideoUrl('Barbell Back Squat')).toBe('https://www.youtube.com/results?search_query=Barbell%20Back%20Squat%20exercise%20proper%20form');
  });
});
