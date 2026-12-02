/**
 * Pure helpers for the opt-in AI trainer: the data it can look up, and the
 * validation that turns its suggestions into Proposals. The trainer never edits
 * the program itself; everything goes through the Coach tab for approval.
 */
import { computeRecords, doneSets, entryBestE1rm, entryTopWeight, entryVolume, exerciseHistory, formatSets, DAY, WEEK } from './calc';
import { repLabel, targetLabel, uid, type ExMap } from './program';
import type { BodyMetric, Change, CheckIn, Equipment, Exercise, Muscle, ProgramVersion, Proposal, Session, Settings, TemplateItem } from './types';

// ---------------------------------------------------------------- lookups

const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

export function programSummary(version: ProgramVersion, ex: ExMap, unit: string) {
  return {
    label: version.label,
    version: version.number,
    block: version.blockNumber,
    block_started: iso(version.blockStart),
    deload_active: !!version.deload,
    rotation: version.rotation,
    workouts: version.workouts.map((w) => ({
      workout_id: w.id,
      name: w.name,
      items: w.items.map((it) => ({
        item_id: it.id,
        exercise_id: it.exerciseId,
        exercise: ex[it.exerciseId]?.name ?? it.exerciseId,
        sets: it.sets,
        reps: it.workSec ? undefined : repLabel(it) || undefined,
        weight: it.targetWeight,
        work_sec: it.workSec,
        off_sec: it.offSec,
        rest_sec: it.restSec,
        per_side: it.perSide || undefined,
        superset: it.supersetGroup,
        summary: targetLabel(it, ex[it.exerciseId], unit)
      }))
    }))
  };
}

export function sessionsSummary(sessions: Session[], ex: ExMap, unit: string, opts: { days?: number; limit?: number; now: number }) {
  const since = opts.now - (opts.days ?? 28) * DAY;
  const done = sessions
    .filter((s) => s.status === 'done' && s.startedAt >= since)
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, opts.limit ?? 20);
  return {
    unit,
    count: done.length,
    workouts: done.map((s) => ({
      date: iso(s.startedAt),
      workout: `${s.workoutId} · ${s.workoutName}`,
      minutes: s.endedAt ? Math.round((s.endedAt - s.startedAt) / 60000) : undefined,
      rpe: s.rpe,
      deload: s.deload || undefined,
      notes: s.notes,
      exercises: s.entries.map((e) => ({
        exercise: ex[e.exerciseId]?.name ?? e.exerciseId,
        target: targetLabel(e.target, ex[e.exerciseId], unit),
        done: e.skipped ? 'skipped' : formatSets(e, unit) || 'nothing logged',
        prs: doneSets(e).flatMap((x) => x.pr ?? []).length || undefined,
        pain: e.pain || undefined,
        notes: e.notes
      }))
    }))
  };
}

export function exerciseHistorySummary(sessions: Session[], ex: ExMap, exerciseId: string, unit: string) {
  const e = ex[exerciseId];
  if (!e) return { error: `Unknown exercise_id "${exerciseId}". Use search_exercises to find the right id.` };
  const hist = exerciseHistory(sessions, exerciseId).slice(-12);
  const r = computeRecords(sessions, exerciseId);
  return {
    exercise: e.name,
    unit,
    records: { heaviest: r.heaviest || undefined, best_e1rm: Math.round(r.bestE1rm) || undefined, most_reps: r.mostReps || undefined },
    sessions: hist.map(({ session, entry }) => ({
      date: iso(session.startedAt),
      sets: formatSets(entry, unit),
      top_weight: entryTopWeight(entry) || undefined,
      e1rm: Math.round(entryBestE1rm(entry)) || undefined,
      volume: Math.round(entryVolume(entry)) || undefined
    }))
  };
}

/** Least-squares slope of weight per week over the given points. */
export function weeklyTrend(points: { date: number; weight: number }[]): number | undefined {
  if (points.length < 2) return undefined;
  const xs = points.map((p) => p.date / WEEK);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = points.reduce((a, p) => a + p.weight, 0) / points.length;
  let num = 0;
  let den = 0;
  points.forEach((p, i) => {
    num += (xs[i] - mx) * (p.weight - my);
    den += (xs[i] - mx) ** 2;
  });
  return den ? num / den : undefined;
}

const r1 = (n: number | undefined) => (n === undefined ? undefined : Math.round(n * 10) / 10);

export function bodySummary(metrics: BodyMetric[], settings: Settings, checkins: CheckIn[], now: number) {
  const sorted = [...metrics].sort((a, b) => a.date - b.date);
  const weights = sorted.filter((m) => m.weight !== undefined).map((m) => ({ date: m.date, weight: m.weight! }));
  const latest = weights[weights.length - 1];
  const recent = weights.filter((w) => w.date >= now - 8 * WEEK);
  const trend = weeklyTrend(recent);
  const bf = [...sorted].reverse().find((m) => m.bodyFat !== undefined);
  const meas = [...sorted].reverse().find((m) => Object.keys(m.measurements ?? {}).length);
  const goal = settings.goalWeight;
  let goalInfo: Record<string, unknown> | undefined;
  if (goal !== undefined) {
    const toGo = latest ? goal - latest.weight : undefined;
    const weeksLeft = settings.goalDate ? Math.max(0, (settings.goalDate - now) / WEEK) : undefined;
    goalInfo = {
      goal_weight: goal,
      target_date: settings.goalDate ? iso(settings.goalDate) : undefined,
      to_go: r1(toGo),
      weeks_left: r1(weeksLeft),
      needed_per_week: toGo !== undefined && weeksLeft ? r1(toGo / weeksLeft) : undefined,
      on_track:
        toGo !== undefined && trend !== undefined && Math.abs(toGo) > 0.2
          ? Math.sign(trend) === Math.sign(toGo) && (weeksLeft === undefined || Math.abs(trend) * weeksLeft >= Math.abs(toGo) * 0.8)
          : undefined
    };
  }
  const last = [...checkins].sort((a, b) => b.date - a.date)[0];
  return {
    unit: settings.unit,
    training_goal: settings.goal,
    planned_days_per_week: settings.plannedDaysPerWeek,
    body_weight: latest ? { latest: latest.weight, date: iso(latest.date), change_per_week_8wk: r1(trend), entries_last_8wk: recent.length } : 'not logged yet',
    weight_goal: goalInfo ?? 'not set (the user can set one in More → Body stats)',
    body_fat_pct: bf ? { latest: bf.bodyFat, date: iso(bf.date) } : undefined,
    measurements: meas ? { ...meas.measurements, date: iso(meas.date) } : undefined,
    last_check_in: last
      ? { date: iso(last.date), energy_1to5: last.energy, pain: last.pain, unavailable_equipment: last.unavailable, days_available: last.daysAvailable, notes: last.notes }
      : undefined
  };
}

export function searchExercises(ex: ExMap, q: { query?: string; muscle?: string; equipment?: string }) {
  const query = q.query?.toLowerCase().trim();
  const list = Object.values(ex)
    .filter((e) => !query || e.name.toLowerCase().includes(query) || e.id.includes(query) || e.pattern.includes(query))
    .filter((e) => !q.muscle || e.primary.includes(q.muscle as Muscle) || e.secondary.includes(q.muscle as Muscle))
    .filter((e) => !q.equipment || e.equipment.includes(q.equipment as Equipment))
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    total: list.length,
    exercises: list.slice(0, 30).map((e) => ({
      exercise_id: e.id,
      name: e.name,
      type: e.type,
      primary: e.primary,
      equipment: e.equipment,
      pattern: e.pattern,
      alternatives: e.alternatives.slice(0, 8),
      disliked: e.disliked || undefined,
      unavailable: e.unavailable || undefined
    }))
  };
}

export function activeWorkoutSummary(session: Session | undefined | null, ex: ExMap, unit: string, now: number) {
  if (!session) return { active: false };
  return {
    active: true,
    workout: `${session.workoutId} · ${session.workoutName}`,
    minutes_in: Math.round((now - session.startedAt) / 60000),
    unit,
    exercises: session.entries.map((e) => ({
      exercise: ex[e.exerciseId]?.name ?? e.exerciseId,
      exercise_id: e.exerciseId,
      target: targetLabel(e.target, ex[e.exerciseId], unit),
      sets: e.sets.map((s, i) => ({ set: i + 1, weight: s.weight, reps: s.reps, done: s.done })),
      skipped: e.skipped || undefined,
      pain: e.pain || undefined,
      notes: e.notes
    }))
  };
}

// ---------------------------------------------------------------- proposals

export type TrainerChangeInput = {
  type: 'set_weight' | 'set_reps' | 'set_sets' | 'set_rest' | 'set_work' | 'swap_exercise' | 'add_exercise';
  workout_id: string;
  item_id?: string;
  exercise_id?: string;
  weight?: number;
  rep_min?: number;
  rep_max?: number;
  sets?: number;
  rest_sec?: number;
  work_sec?: number;
  off_sec?: number;
};

export interface TrainerProposalInput {
  title: string;
  reason: string;
  changes: TrainerChangeInput[];
}

type Result = { ok: true; proposal: Proposal } | { ok: false; error: string };

const isNum = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

function usable(e: Exercise | undefined, id: string): string | null {
  if (!e) return `Unknown exercise_id "${id}". Use search_exercises to find the right id.`;
  if (e.disliked) return `${e.name} is marked as disliked. Pick something else.`;
  if (e.unavailable) return `${e.name} is marked as unavailable (no equipment). Pick something else.`;
  return null;
}

/**
 * Validate the trainer's suggested changes against the current program and turn
 * them into a pending Proposal. Nothing is applied here.
 */
export function buildTrainerProposal(version: ProgramVersion, ex: ExMap, input: TrainerProposalInput, now: number): Result {
  const title = String(input?.title ?? '').trim().slice(0, 80);
  const reason = String(input?.reason ?? '').trim().slice(0, 600);
  if (!title) return { ok: false, error: 'A short title is required.' };
  if (!reason) return { ok: false, error: 'Explain the reason for the change.' };
  if (!Array.isArray(input.changes) || input.changes.length === 0) return { ok: false, error: 'At least one change is required.' };
  if (input.changes.length > 12) return { ok: false, error: 'Too many changes in one proposal (max 12). Split it up.' };

  const changes: Change[] = [];
  const workouts = new Set<string>();
  for (const [n, c] of input.changes.entries()) {
    const where = `changes[${n}]`;
    const w = version.workouts.find((x) => x.id === c?.workout_id);
    if (!w) return { ok: false, error: `${where}: unknown workout_id "${c?.workout_id}". Valid ids: ${version.workouts.map((x) => x.id).join(', ')}.` };
    workouts.add(w.id);

    if (c.type === 'add_exercise') {
      const id = String(c.exercise_id ?? '');
      const bad = usable(ex[id], id);
      if (bad) return { ok: false, error: `${where}: ${bad}` };
      if (w.items.some((i) => i.exerciseId === id)) return { ok: false, error: `${where}: ${ex[id].name} is already in workout ${w.id}.` };
      if (!isNum(c.sets, 1, 10)) return { ok: false, error: `${where}: sets must be 1–10.` };
      const e = ex[id];
      const interval = e.type === 'interval';
      const item: TemplateItem = { id: uid(), exerciseId: id, sets: c.sets!, restSec: isNum(c.rest_sec, 0, 600) ? c.rest_sec! : interval ? 30 : 60, perSide: e.perSide };
      if (interval) {
        item.workSec = isNum(c.work_sec, 5, 600) ? c.work_sec : 30;
        item.offSec = isNum(c.off_sec, 0, 600) ? c.off_sec : 30;
      } else {
        if (!isNum(c.rep_min, 1, 100) || !isNum(c.rep_max, c.rep_min ?? 1, 100)) return { ok: false, error: `${where}: rep_min and rep_max (1–100, min ≤ max) are required.` };
        item.repMin = c.rep_min;
        item.repMax = c.rep_max;
        if (isNum(c.weight, 0.5, 2000)) item.targetWeight = c.weight;
      }
      changes.push({ type: 'addItem', workoutId: w.id, item });
      continue;
    }

    const it = w.items.find((i) => i.id === c.item_id);
    if (!it) return { ok: false, error: `${where}: unknown item_id "${c.item_id}" in workout ${w.id}. Call get_program for item ids.` };
    const base = { workoutId: w.id, itemId: it.id, exerciseId: it.exerciseId };
    const isInterval = !!it.workSec || ex[it.exerciseId]?.type === 'interval';

    switch (c.type) {
      case 'set_weight':
        if (isInterval) return { ok: false, error: `${where}: ${ex[it.exerciseId]?.name} is timed; use set_work instead.` };
        if (!isNum(c.weight, 0.5, 2000)) return { ok: false, error: `${where}: weight must be a positive number.` };
        changes.push({ type: 'setWeight', ...base, from: it.targetWeight, to: c.weight! });
        break;
      case 'set_reps':
        if (isInterval) return { ok: false, error: `${where}: ${ex[it.exerciseId]?.name} is timed; use set_work instead.` };
        if (!isNum(c.rep_min, 1, 100) || !isNum(c.rep_max, c.rep_min ?? 1, 100)) return { ok: false, error: `${where}: rep_min and rep_max must be 1–100 with min ≤ max.` };
        changes.push({ type: 'setReps', ...base, fromMin: it.repMin, fromMax: it.repMax, toMin: c.rep_min!, toMax: c.rep_max! });
        break;
      case 'set_sets':
        if (!isNum(c.sets, 1, 10)) return { ok: false, error: `${where}: sets must be 1–10.` };
        changes.push({ type: 'setSets', ...base, from: it.sets, to: c.sets! });
        break;
      case 'set_rest':
        if (!isNum(c.rest_sec, 0, 600)) return { ok: false, error: `${where}: rest_sec must be 0–600.` };
        changes.push({ type: 'setRest', ...base, from: it.restSec, to: c.rest_sec! });
        break;
      case 'set_work':
        if (!isInterval) return { ok: false, error: `${where}: set_work only applies to timed exercises.` };
        if (!isNum(c.work_sec, 5, 600)) return { ok: false, error: `${where}: work_sec must be 5–600.` };
        changes.push({ type: 'setWork', ...base, from: it.workSec ?? 30, to: c.work_sec! });
        break;
      case 'swap_exercise': {
        const to = String(c.exercise_id ?? '');
        const bad = usable(ex[to], to);
        if (bad) return { ok: false, error: `${where}: ${bad}` };
        if (to === it.exerciseId) return { ok: false, error: `${where}: that is already the exercise in this slot.` };
        const newTarget: Partial<TemplateItem> = {};
        if (isNum(c.rep_min, 1, 100) && isNum(c.rep_max, c.rep_min!, 100)) Object.assign(newTarget, { repMin: c.rep_min, repMax: c.rep_max, toFailure: false });
        if (isNum(c.weight, 0.5, 2000)) newTarget.targetWeight = c.weight;
        changes.push({ type: 'swap', workoutId: w.id, itemId: it.id, from: it.exerciseId, to, ...(Object.keys(newTarget).length ? { newTarget } : {}) });
        break;
      }
      default:
        return { ok: false, error: `${where}: unknown change type "${(c as { type?: string })?.type}".` };
    }
  }

  return {
    ok: true,
    proposal: {
      key: `trainer:${now}`,
      kind: 'trainer',
      title,
      reason,
      workouts: [...workouts],
      options: [{ label: 'Apply', changes }],
      status: 'pending',
      createdAt: now,
      baseVersionId: version.id!
    }
  };
}

// ---------------------------------------------------------------- API helpers

/**
 * After a mid-output model fallback, the API requires that thinking, redacted
 * thinking and tool_use blocks before the last `fallback` block are not echoed
 * back. Everything from the fallback block on is kept as-is.
 */
export function sanitizeAssistantContent<T extends { type: string }>(blocks: T[]): T[] {
  let last = -1;
  blocks.forEach((b, i) => {
    if (b.type === 'fallback') last = i;
  });
  if (last < 0) return blocks;
  return blocks.filter((b, i) => i >= last || !['thinking', 'redacted_thinking', 'tool_use'].includes(b.type));
}

/** Rough USD cost of one response at Claude Opus 5.5 list prices. */
export function estimateCost(u: { input_tokens?: number | null; output_tokens?: number | null; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null }): number {
  const M = 1_000_000;
  return ((u.input_tokens ?? 0) * 4 + (u.cache_creation_input_tokens ?? 0) * 5 + (u.cache_read_input_tokens ?? 0) * 0.2 + (u.output_tokens ?? 0) * 20) / M;
}

/** A YouTube search for a form demo of this exercise. */
export function demoVideoUrl(name: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${name} exercise proper form`)}`;
}
