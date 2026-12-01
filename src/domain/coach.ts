/**
 * The coach: pure, rule-based functions that read workout history and
 * return *proposals*. Nothing here changes the program; proposals are only
 * applied when the user accepts them.
 */
import { affectsArea } from './library';
import { DAY, WEEK, doneSets, entryBestE1rm, entryVolume, roundTo, startOfDay, startOfWeek, weightForReps } from './calc';
import { exName, repLabel, uid, type ExMap } from './program';
import type {
  BodyArea,
  Change,
  CheckIn,
  Equipment,
  Exercise,
  Goal,
  Muscle,
  ProgramVersion,
  Proposal,
  ProposalKind,
  ProposalOption,
  Session,
  SessionEntry,
  Settings,
  TemplateItem,
  WorkoutTemplate
} from './types';
import { MUSCLES } from './types';

export interface CoachInput {
  version: ProgramVersion; // must have id
  versions: ProgramVersion[];
  sessions: Session[];
  proposals: Proposal[];
  checkins: CheckIn[];
  settings: Settings;
  ex: ExMap;
  now: number;
}

export interface CoachResult {
  create: Proposal[];
  supersede: number[];
  wake: number[];
}

export interface Phase {
  name: string;
  min: number;
  max: number;
  rest: number;
}

export const PHASES: Record<Goal, Phase[]> = {
  muscle: [
    { name: 'Hypertrophy', min: 12, max: 15, rest: 60 },
    { name: 'Strength', min: 6, max: 10, rest: 90 }
  ],
  strength: [
    { name: 'Strength', min: 6, max: 10, rest: 90 },
    { name: 'Heavy strength', min: 4, max: 6, rest: 120 }
  ],
  fatloss: [
    { name: 'Metabolic', min: 12, max: 15, rest: 45 },
    { name: 'Strength-endurance', min: 8, max: 12, rest: 60 }
  ],
  general: [
    { name: 'Hypertrophy', min: 12, max: 15, rest: 60 },
    { name: 'Strength', min: 8, max: 12, rest: 60 }
  ]
};

// ---------------------------------------------------------------- helpers

export function itemHistory(sessions: Session[], workoutId: string, item: TemplateItem): SessionEntry[] {
  return sessions
    .filter((s) => s.status === 'done' && !s.deload && s.workoutId === workoutId)
    .sort((a, b) => a.startedAt - b.startedAt)
    .flatMap((s) => s.entries.filter((e) => e.itemId === item.id && e.exerciseId === item.exerciseId && !e.skipped && doneSets(e).length));
}

function workoutSessions(sessions: Session[], workoutId: string): Session[] {
  return sessions.filter((s) => s.status === 'done' && s.workoutId === workoutId).sort((a, b) => a.startedAt - b.startedAt);
}

export function recentCheckIn(checkins: CheckIn[], now: number, days = 7): CheckIn | undefined {
  return [...checkins].filter((c) => now - c.date <= days * DAY).sort((a, b) => b.date - a.date)[0];
}

function programExerciseIds(v: ProgramVersion): Set<string> {
  return new Set(v.workouts.flatMap((w) => w.items.map((i) => i.exerciseId)));
}

export function isBlocked(key: string, proposals: Proposal[], settings: Settings, now: number, signal?: number): boolean {
  return proposals.some((p) => {
    if (p.key !== key) return false;
    if (p.status === 'pending' || p.status === 'snoozed') return true;
    if (p.status === 'rejected' && now - (p.resolvedAt ?? p.createdAt) < settings.rejectCooldownDays * DAY) {
      // Data changed significantly (10%+) -> allowed to ask again.
      if (signal !== undefined && p.signal !== undefined && p.signal > 0 && signal >= p.signal * 1.1) return false;
      return true;
    }
    return false;
  });
}

interface AltOptions {
  program: Set<string>;
  pain: BodyArea[];
  unavailable: Equipment[];
  itemId: string;
  proposals: Proposal[];
  settings: Settings;
  now: number;
  exclude?: Set<string>;
  preferJointFriendly?: boolean;
}

export function pickAlternatives(ex: Exercise, map: ExMap, o: AltOptions): Exercise[] {
  const list = ex.alternatives
    .map((id) => map[id])
    .filter((a): a is Exercise => !!a)
    .filter((a) => !a.disliked && !a.unavailable)
    .filter((a) => !o.program.has(a.id) && !o.exclude?.has(a.id))
    .filter((a) => !a.equipment.some((eq) => o.unavailable.includes(eq)))
    .filter((a) => !o.pain.some((area) => affectsArea(a, area)))
    .filter((a) => !isBlocked(`swap:${o.itemId}:${a.id}`, o.proposals, o.settings, o.now));
  const score = (a: Exercise) => {
    let s = 0;
    if (a.type === ex.type) s += 4;
    if (a.pattern === ex.pattern) s += 2;
    if (o.preferJointFriendly && a.equipment.some((e) => e === 'machine' || e === 'cable')) s += 3;
    return s;
  };
  return list.sort((a, b) => score(b) - score(a));
}

/** Target fields that make sense when swapping into a new exercise. */
export function swapTarget(item: TemplateItem, to: Exercise): Partial<TemplateItem> {
  if (to.type === 'interval') return { workSec: item.workSec ?? 30, offSec: item.offSec ?? 30 };
  if (item.toFailure && to.type === 'weight') return { toFailure: false, repMin: 8, repMax: 12 };
  return {};
}

function proposal(
  input: CoachInput,
  kind: ProposalKind,
  key: string,
  title: string,
  reason: string,
  workouts: string[],
  options: ProposalOption[],
  signal?: number
): Proposal {
  return {
    key,
    kind,
    title,
    reason,
    workouts,
    options,
    status: 'pending',
    createdAt: input.now,
    baseVersionId: input.version.id!,
    signal
  };
}

const fmtSets = (e: SessionEntry) => doneSets(e).map((s) => s.reps ?? 0).join('/');

// ---------------------------------------------------------------- rules

export function progressionRules(input: CoachInput, out: Proposal[], touched: Set<string>) {
  const { version, sessions, settings, ex, proposals, now } = input;
  const unit = settings.unit;
  for (const w of version.workouts) {
    for (const it of w.items) {
      const e = ex[it.exerciseId];
      if (!e) continue;
      const hist = itemHistory(sessions, w.id, it);
      const N = settings.progressSessions;
      const M = settings.struggleSessions;
      const lastN = hist.slice(-N);
      const name = e.name;

      // --- Interval: completed every round -> longer work interval
      if (e.type === 'interval') {
        if (lastN.length === N && lastN.every((h) => doneSets(h).length >= it.sets) && (it.workSec ?? 30) < 45) {
          const to = (it.workSec ?? 30) + 5;
          const key = `work:${it.id}:${to}`;
          if (!isBlocked(key, proposals, settings, now)) {
            out.push(
              proposal(input, 'increase', key, `${name}: longer work intervals`, `You completed all ${it.sets} rounds in your last ${N} sessions.`, [w.id], [
                { label: `Work ${to}s per round`, changes: [{ type: 'setWork', workoutId: w.id, itemId: it.id, exerciseId: e.id, from: it.workSec ?? 30, to }] }
              ])
            );
            touched.add(it.id);
          }
        }
        continue;
      }

      // --- Bodyweight to failure (e.g. pull ups): add load once reps are high
      if (it.toFailure) {
        if (lastN.length === N && lastN.every((h) => doneSets(h).length >= it.sets && doneSets(h).every((s) => (s.reps ?? 0) >= 12))) {
          const to = (it.targetWeight ?? 0) + settings.smallIncrement;
          const key = `bwload:${it.id}:${to}`;
          if (!isBlocked(key, proposals, settings, now)) {
            out.push(
              proposal(
                input,
                'increase',
                key,
                `${name}: add weight`,
                `You did 12+ reps on every set in your last ${N} sessions (${lastN.map(fmtSets).join(', ')}).`,
                [w.id],
                [{ label: `Add ${to} ${unit} (belt or dumbbell)`, changes: [{ type: 'setWeight', workoutId: w.id, itemId: it.id, exerciseId: e.id, from: it.targetWeight, to }] }]
              )
            );
            touched.add(it.id);
          }
        }
        continue;
      }
      if (it.repMax === undefined || it.repMin === undefined) continue;

      const hitTop = (h: SessionEntry) => doneSets(h).length >= it.sets && doneSets(h).every((s) => (s.reps ?? 0) >= it.repMax!);

      // --- Bodyweight with a rep range: more reps, then added weight
      if (e.type === 'bodyweight') {
        if (lastN.length === N && lastN.every(hitTop)) {
          if (it.repMax < 25 && !it.targetWeight) {
            const toMin = it.repMin + 2;
            const toMax = it.repMax + 2;
            const key = `bwreps:${it.id}:${toMax}`;
            if (!isBlocked(key, proposals, settings, now)) {
              out.push(
                proposal(input, 'increase', key, `${name}: more reps`, `You hit ${it.repMax}+ reps on every set in your last ${N} sessions (${lastN.map(fmtSets).join(', ')}).`, [w.id], [
                  { label: `Target ${toMin}–${toMax} reps`, changes: [{ type: 'setReps', workoutId: w.id, itemId: it.id, exerciseId: e.id, fromMin: it.repMin, fromMax: it.repMax, toMin, toMax }] }
                ])
              );
              touched.add(it.id);
            }
          } else {
            const to = (it.targetWeight ?? 0) + settings.smallIncrement;
            const key = `bwload:${it.id}:${to}`;
            if (!isBlocked(key, proposals, settings, now)) {
              out.push(
                proposal(input, 'increase', key, `${name}: add weight`, `You hit the top of your rep range on every set in your last ${N} sessions.`, [w.id], [
                  { label: `Hold ${to} ${unit}`, changes: [{ type: 'setWeight', workoutId: w.id, itemId: it.id, exerciseId: e.id, from: it.targetWeight, to }] }
                ])
              );
              touched.add(it.id);
            }
          }
        }
        continue;
      }

      // --- Weighted: double progression
      if (lastN.length === N && lastN.every(hitTop)) {
        const weights = lastN.map((h) => Math.min(...doneSets(h).map((s) => s.weight ?? 0)));
        const W = weights[weights.length - 1];
        const sameWeight = weights.every((x) => x >= W) && W > 0;
        if (sameWeight && W >= (it.targetWeight ?? 0)) {
          const inc = e.bigLift ? settings.bigIncrement : settings.smallIncrement;
          const to = W + inc;
          const key = `inc:${it.id}:${to}`;
          if (!isBlocked(key, proposals, settings, now)) {
            out.push(
              proposal(
                input,
                'increase',
                key,
                `${name}: ${W} → ${to} ${unit}`,
                `You hit ${lastN.map(fmtSets).join(' and ')} at ${W} ${unit} — the top of your ${repLabel(it)}-rep target on every set — in your last ${N} sessions.`,
                [w.id],
                [{ label: `Increase to ${to} ${unit}`, changes: [{ type: 'setWeight', workoutId: w.id, itemId: it.id, exerciseId: e.id, from: it.targetWeight ?? W, to }] }]
              )
            );
            touched.add(it.id);
            continue;
          }
        }
      }

      // --- Struggling: missed the bottom of the range repeatedly
      const lastM = hist.slice(-M);
      const avgReps = (h: SessionEntry) => doneSets(h).reduce((a, s) => a + (s.reps ?? 0), 0) / Math.max(1, doneSets(h).length);
      if (lastM.length === M && lastM.every((h) => avgReps(h) < it.repMin! - 1)) {
        const W = it.targetWeight ?? Math.max(...doneSets(lastM[lastM.length - 1]).map((s) => s.weight ?? 0));
        if (W > 0) {
          const step = settings.smallIncrement;
          const to = Math.max(step, Math.min(W - step, roundTo(W * 0.9, step)));
          const key = `drop:${it.id}:${to}`;
          if (!isBlocked(key, proposals, settings, now)) {
            out.push(
              proposal(
                input,
                'struggle',
                key,
                `${name}: reps below target`,
                `You averaged well under ${it.repMin} reps in your last ${M} sessions (${lastM.map(fmtSets).join(', ')} at ${W} ${unit}).`,
                [w.id],
                [
                  { label: `Drop to ${to} ${unit}`, changes: [{ type: 'setWeight', workoutId: w.id, itemId: it.id, exerciseId: e.id, from: W, to }] },
                  { label: `Keep ${W} ${unit} and push`, changes: [{ type: 'setWeight', workoutId: w.id, itemId: it.id, exerciseId: e.id, from: it.targetWeight, to: W }] }
                ]
              )
            );
            touched.add(it.id);
          }
        }
      }
    }
  }
}

export function plateauRules(input: CoachInput, out: Proposal[], touched: Set<string>, ctx: { pain: BodyArea[]; unavailable: Equipment[] }) {
  const { version, sessions, settings, ex, proposals, now } = input;
  const P = settings.plateauSessions;
  const program = programExerciseIds(version);
  for (const w of version.workouts) {
    for (const it of w.items) {
      const e = ex[it.exerciseId];
      if (!e || e.type !== 'weight' || touched.has(it.id)) continue;
      const hist = itemHistory(sessions, w.id, it);
      if (hist.length < P + 1) continue;
      const recent = hist.slice(-P);
      const before = hist.slice(0, -P);
      const bestBefore = Math.max(...before.map(entryBestE1rm));
      const volBefore = Math.max(...before.map(entryVolume));
      const bestRecent = Math.max(...recent.map(entryBestE1rm));
      const volRecent = Math.max(...recent.map(entryVolume));
      if (bestRecent > bestBefore || volRecent > volBefore) continue;
      const key = `plateau:${it.id}:${Math.round(bestBefore)}`;
      if (isBlocked(key, proposals, settings, now, bestBefore)) continue;

      const options: ProposalOption[] = [];
      const alt = pickAlternatives(e, ex, { program, pain: ctx.pain, unavailable: ctx.unavailable, itemId: it.id, proposals, settings, now })[0];
      if (alt) options.push({ label: `Swap to ${alt.name}`, changes: [{ type: 'swap', workoutId: w.id, itemId: it.id, from: e.id, to: alt.id, newTarget: swapTarget(it, alt) }] });
      if (it.repMin !== undefined && it.repMax !== undefined) {
        const heavy = it.repMax >= 12;
        const toMin = heavy ? 8 : 12;
        const toMax = heavy ? 10 : 15;
        const to = roundTo(weightForReps(bestBefore, toMax), settings.smallIncrement);
        options.push({
          label: heavy ? `Go heavier: ${toMin}–${toMax} reps @ ${to} ${settings.unit}` : `Go lighter: ${toMin}–${toMax} reps @ ${to} ${settings.unit}`,
          changes: [
            { type: 'setReps', workoutId: w.id, itemId: it.id, exerciseId: e.id, fromMin: it.repMin, fromMax: it.repMax, toMin, toMax },
            { type: 'setWeight', workoutId: w.id, itemId: it.id, exerciseId: e.id, from: it.targetWeight, to }
          ]
        });
      }
      if (it.sets < 5) options.push({ label: `Add a set (${it.sets} → ${it.sets + 1})`, changes: [{ type: 'setSets', workoutId: w.id, itemId: it.id, exerciseId: e.id, from: it.sets, to: it.sets + 1 }] });
      if (!options.length) continue;
      out.push(
        proposal(
          input,
          'plateau',
          key,
          `${e.name}: plateau`,
          `No improvement in estimated 1RM (best ${Math.round(bestBefore)} ${settings.unit}) or volume over your last ${P} sessions. Pick one way to break through.`,
          [w.id],
          options,
          bestBefore
        )
      );
      touched.add(it.id);
    }
  }
}

export function painAndSkipRules(input: CoachInput, out: Proposal[], touched: Set<string>, ctx: { pain: BodyArea[]; unavailable: Equipment[]; checkin?: CheckIn }) {
  const { version, sessions, settings, ex, proposals, now } = input;
  const program = programExerciseIds(version);
  const chosen = new Set<string>();
  for (const w of version.workouts) {
    const ws = workoutSessions(sessions, w.id).slice(-3);
    for (const it of w.items) {
      if (touched.has(it.id)) continue;
      const e = ex[it.exerciseId];
      if (!e) continue;
      const entries = ws.map((s) => s.entries.find((x) => x.itemId === it.id && x.exerciseId === it.exerciseId));
      const lastEntry = entries[entries.length - 1];
      const skipped = entries.filter((x) => !x || x.skipped || !doneSets(x).length).length;
      const reportedArea = ctx.pain.find((a) => affectsArea(e, a));
      const eqBlocked = e.equipment.find((eq) => ctx.unavailable.includes(eq));

      let kind: ProposalKind | undefined;
      let reason = '';
      if (lastEntry?.pain) {
        kind = 'pain';
        reason = `You flagged pain or discomfort on ${e.name} last session.`;
      } else if (reportedArea) {
        kind = 'pain';
        reason = `You reported ${reportedArea} pain in your check-in, and ${e.name} loads that area.`;
      } else if (eqBlocked) {
        kind = 'equipment';
        reason = `You said you can't access ${eqBlocked} equipment right now.`;
      } else if (ws.length >= 3 && skipped >= 2) {
        kind = 'skip';
        reason = `You skipped ${e.name} in ${skipped} of your last ${ws.length} ${w.name} sessions.`;
      }
      if (!kind) continue;

      const alts = pickAlternatives(e, ex, {
        program,
        pain: ctx.pain,
        unavailable: ctx.unavailable,
        itemId: it.id,
        proposals,
        settings,
        now,
        exclude: chosen,
        preferJointFriendly: kind === 'pain'
      }).slice(0, 3);
      if (!alts.length) {
        // No safe alternative: offer to ease off instead.
        if (kind !== 'pain' || it.workSec) continue;
        const key = `painlight:${it.id}`;
        if (isBlocked(key, proposals, settings, now)) continue;
        const changes: Change[] = [];
        if (it.sets > 1) changes.push({ type: 'setSets', workoutId: w.id, itemId: it.id, exerciseId: e.id, from: it.sets, to: it.sets - 1 });
        if (it.targetWeight) changes.push({ type: 'setWeight', workoutId: w.id, itemId: it.id, exerciseId: e.id, from: it.targetWeight, to: roundTo(it.targetWeight * 0.8, settings.smallIncrement) });
        if (!changes.length) continue;
        out.push(
          proposal(input, 'pain', key, `${e.name}: ease off`, `${reason} None of its alternatives avoid that area, so the coach suggests lighter work instead.`, [w.id], [
            { label: it.targetWeight ? `1 fewer set, 20% lighter` : `1 fewer set`, changes }
          ])
        );
        touched.add(it.id);
        continue;
      }
      const key = `${kind}:${it.id}:${alts[0].id}`;
      if (isBlocked(key, proposals, settings, now)) continue;
      chosen.add(alts[0].id);
      out.push(
        proposal(
          input,
          kind,
          key,
          kind === 'pain' ? `${e.name}: easier on the joints` : kind === 'equipment' ? `${e.name}: equipment swap` : `${e.name}: replace a skipped exercise`,
          reason,
          [w.id],
          alts.map((a) => ({ label: `Swap to ${a.name}`, changes: [{ type: 'swap', workoutId: w.id, itemId: it.id, from: e.id, to: a.id, newTarget: swapTarget(it, a) } as Change] }))
        )
      );
      touched.add(it.id);
    }
  }
}

export function lastDeloadStart(versions: ProgramVersion[]): number | undefined {
  const starts = versions.filter((v) => v.deload).map((v) => v.deload!.start);
  return starts.length ? Math.max(...starts) : undefined;
}

export function deloadRules(input: CoachInput, out: Proposal[], ctx: { checkin?: CheckIn }) {
  const { version, versions, sessions, settings, ex, proposals, now } = input;
  if (version.deload) {
    if (now - version.deload.start >= 7 * DAY) {
      const key = `enddeload:${version.deload.start}`;
      if (!isBlocked(key, proposals, settings, now)) {
        out.push(
          proposal(input, 'endDeload', key, 'Deload week is done', 'It has been a week since your deload started. Return to your normal program?', version.rotation, [
            { label: 'Return to normal training', changes: [{ type: 'endDeload' }] }
          ])
        );
      }
    }
    return;
  }
  const done = sessions.filter((s) => s.status === 'done' && !s.deload);
  if (!done.length) return;
  const reasons: string[] = [];
  let signal = 0;
  const week = done.filter((s) => now - s.startedAt <= 7 * DAY && s.rpe);
  if (week.length >= 2) {
    const avg = week.reduce((a, s) => a + (s.rpe ?? 0), 0) / week.length;
    if (avg >= 9) {
      reasons.push(`your average effort rating this week is ${avg.toFixed(1)}/10`);
      signal = avg;
    }
  }
  if (ctx.checkin && ctx.checkin.energy <= 2) reasons.push(`you rated your energy ${ctx.checkin.energy}/5 in your check-in`);

  // Performance drop across several lifts in the last 2 weeks
  const exIds = new Set(done.flatMap((s) => s.entries.map((e) => e.exerciseId)));
  let drops = 0;
  for (const id of exIds) {
    if (ex[id]?.type !== 'weight') continue;
    const hist = done
      .sort((a, b) => a.startedAt - b.startedAt)
      .flatMap((s) => s.entries.filter((e) => e.exerciseId === id && !e.skipped && doneSets(e).length).map((e) => ({ t: s.startedAt, v: entryBestE1rm(e) })));
    if (hist.length < 3) continue;
    const last = hist[hist.length - 1];
    if (now - last.t > 14 * DAY) continue;
    const best = Math.max(...hist.slice(0, -1).map((h) => h.v));
    if (last.v < best * 0.9) drops++;
  }
  if (drops >= 3) reasons.push(`performance dropped 10%+ on ${drops} lifts`);

  const firstSession = Math.min(...done.map((s) => s.startedAt));
  const lastDeload = lastDeloadStart(versions);
  const ref = Math.max(lastDeload ?? 0, firstSession);
  const weeks = Math.floor((now - ref) / WEEK);
  // A new block is already a reset, so don't also push a calendar-based deload.
  const blockDue = now - version.blockStart >= settings.blockWeeks * WEEK;
  if (weeks >= settings.deloadEveryWeeks && !blockDue) reasons.push(lastDeload ? `it has been ${weeks} weeks since your last deload` : `you've trained ${weeks} weeks without a deload`);
  if (!reasons.length) return;

  const key = 'deload';
  if (isBlocked(key, proposals, settings, now, signal || undefined)) return;
  const changes: Change[] = [];
  for (const w of version.workouts) {
    const seenGroups = new Set<string>();
    for (const it of w.items) {
      const e = ex[it.exerciseId];
      const to = Math.max(1, Math.round(it.sets * 0.5));
      if (to !== it.sets && !(it.supersetGroup && seenGroups.has(it.supersetGroup))) {
        changes.push({ type: 'setSets', workoutId: w.id, itemId: it.id, exerciseId: it.exerciseId, from: it.sets, to });
      }
      if (it.supersetGroup) seenGroups.add(it.supersetGroup);
      if (e?.type === 'weight') {
        const hist = itemHistory(sessions, w.id, it);
        const base = it.targetWeight ?? (hist.length ? Math.max(...doneSets(hist[hist.length - 1]).map((s) => s.weight ?? 0)) : 0);
        if (base > 0) changes.push({ type: 'setWeight', workoutId: w.id, itemId: it.id, exerciseId: it.exerciseId, from: it.targetWeight, to: roundTo(base * 0.9, settings.smallIncrement) });
      }
    }
  }
  changes.push({ type: 'startDeload' });
  out.push(
    proposal(
      input,
      'deload',
      key,
      'Take a deload week',
      `Recovery check: ${reasons.join('; ')}. A deload keeps the same exercises with about half the sets and 10% less weight for one week, then you return to your normal program.`,
      version.rotation,
      [
        { label: 'Start deload week', changes },
        { label: 'Not now — keep training', changes: [{ type: 'noop' }] }
      ],
      signal || undefined
    )
  );
}

/** Build the next training block. Exported for tests. */
export function buildBlock(input: CoachInput, ctx: { pain: BodyArea[]; unavailable: Equipment[] }): { changes: Change[]; phase: Phase; nextPhase: number } {
  const { version, sessions, settings, ex, proposals, now } = input;
  const phases = PHASES[settings.goal];
  const nextPhase = (version.phase + 1) % phases.length;
  const phase = phases[nextPhase];
  const nextBlock = version.blockNumber + 1;
  const program = programExerciseIds(version);
  const chosen = new Set<string>();
  const changes: Change[] = [{ type: 'startBlock', blockNumber: nextBlock, phase: nextPhase }];

  const accessories: { w: WorkoutTemplate; it: TemplateItem }[] = [];
  for (const w of version.workouts) {
    for (const it of w.items) {
      const e = ex[it.exerciseId];
      if (!e) continue;
      if (e.type === 'interval') {
        const used = new Set([...program, ...chosen]);
        const pool = e.alternatives.map((id) => ex[id]).filter((a) => a && !used.has(a.id) && !a.disliked && !a.unavailable && !a.equipment.some((q) => ctx.unavailable.includes(q)) && !ctx.pain.some((p) => affectsArea(a, p)));
        // rotate deterministically through the pool
        const pick = pool.length ? pool[(nextBlock + accessories.length) % pool.length] : undefined;
        if (pick) {
          chosen.add(pick.id);
          changes.push({ type: 'swap', workoutId: w.id, itemId: it.id, from: e.id, to: pick.id, newTarget: { workSec: it.workSec ?? 30, offSec: it.offSec ?? 30 } });
        }
        if (settings.goal === 'fatloss' && it.sets < 5) changes.push({ type: 'setSets', workoutId: w.id, itemId: it.id, exerciseId: pick?.id ?? e.id, from: it.sets, to: it.sets + 1 });
        continue;
      }
      if (e.main && !it.toFailure && it.repMin !== undefined) {
        changes.push({ type: 'setReps', workoutId: w.id, itemId: it.id, exerciseId: e.id, fromMin: it.repMin, fromMax: it.repMax, toMin: phase.min, toMax: phase.max });
        if (it.restSec !== phase.rest) changes.push({ type: 'setRest', workoutId: w.id, itemId: it.id, exerciseId: e.id, from: it.restSec, to: phase.rest });
        if (e.type === 'weight') {
          const hist = itemHistory(sessions, w.id, it).slice(-3);
          const best = Math.max(0, ...hist.map(entryBestE1rm));
          if (best > 0) {
            const to = Math.floor(weightForReps(best, phase.max) / settings.smallIncrement) * settings.smallIncrement;
            if (to > 0) changes.push({ type: 'setWeight', workoutId: w.id, itemId: it.id, exerciseId: e.id, from: it.targetWeight, to });
          }
        }
        continue;
      }
      if (!e.main) accessories.push({ w, it });
    }
  }

  // Swap about a third of the accessories, rotating which third each block.
  const target = Math.max(1, Math.round(accessories.length / 3));
  const order = accessories.map((a, i) => ({ a, k: (i + nextBlock) % 3 })).sort((x, y) => x.k - y.k);
  let swapped = 0;
  for (const { a } of order) {
    if (swapped >= target) break;
    const e = ex[a.it.exerciseId];
    const alt = pickAlternatives(e, ex, { program, pain: ctx.pain, unavailable: ctx.unavailable, itemId: a.it.id, proposals, settings, now, exclude: chosen })[0];
    if (!alt) continue;
    chosen.add(alt.id);
    changes.push({ type: 'swap', workoutId: a.w.id, itemId: a.it.id, from: e.id, to: alt.id, newTarget: swapTarget(a.it, alt) });
    swapped++;
  }
  return { changes, phase, nextPhase };
}

export function blockRules(input: CoachInput, out: Proposal[], ctx: { pain: BodyArea[]; unavailable: Equipment[] }) {
  const { version, settings, proposals, now, sessions } = input;
  if (version.deload) return;
  if (now - version.blockStart < settings.blockWeeks * WEEK) return;
  if (!sessions.some((s) => s.status === 'done' && s.startedAt >= version.blockStart)) return;
  const key = `block:${version.blockNumber + 1}`;
  if (isBlocked(key, proposals, settings, now)) return;
  const { changes, phase } = buildBlock(input, ctx);
  const weeks = Math.floor((now - version.blockStart) / WEEK);
  out.push(
    proposal(
      input,
      'block',
      key,
      `Start Block ${version.blockNumber + 1}: ${phase.name}`,
      `You've been on Block ${version.blockNumber} for ${weeks} weeks. The new block keeps your main lifts with a ${phase.min}–${phase.max} rep scheme (${phase.rest}s rest), swaps about a third of your accessories, and rotates your conditioning finishers. Untick anything you want to keep.`,
      version.rotation,
      [{ label: `Start Block ${version.blockNumber + 1}`, changes }]
    )
  );
}

export function weeklyMuscleSets(sessions: Session[], ex: ExMap, from: number, to: number): Record<Muscle, number> {
  const totals = Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<Muscle, number>;
  for (const s of sessions) {
    if (s.status !== 'done' || s.startedAt < from || s.startedAt >= to) continue;
    for (const e of s.entries) {
      const x = ex[e.exerciseId];
      if (!x || e.skipped) continue;
      const n = doneSets(e).length;
      x.primary.forEach((m) => m in totals && (totals[m] += n));
      x.secondary.forEach((m) => m in totals && (totals[m] += n * 0.5));
    }
  }
  return totals;
}

export function balanceRules(input: CoachInput, out: Proposal[], touched: Set<string>) {
  const { version, sessions, settings, ex, proposals, now } = input;
  const done = sessions.filter((s) => s.status === 'done');
  if (!done.length) return;
  const first = Math.min(...done.map((s) => s.startedAt));
  if (now - first < 21 * DAY) return;
  const totals = weeklyMuscleSets(sessions, ex, now - 21 * DAY, now + 1);
  const avgs = MUSCLES.map((m) => ({ m, v: totals[m] / 3 }));
  const sorted = [...avgs].map((a) => a.v).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  if (median <= 0) return;
  const program = programExerciseIds(version);
  for (const { m, v } of avgs) {
    if (v >= median / 3) continue;
    const key = `balance:${m}`;
    if (isBlocked(key, proposals, settings, now)) continue;
    const reason = `You averaged ${v.toFixed(1)} sets/week for ${m} over the last 3 weeks, versus a typical ${median.toFixed(1)} for your other muscle groups.`;
    const candidates = version.workouts
      .flatMap((w) => w.items.map((it) => ({ w, it })))
      .filter(({ it }) => ex[it.exerciseId]?.primary.includes(m) && it.sets < 5 && !touched.has(it.id) && !it.supersetGroup)
      .sort((a, b) => a.it.sets - b.it.sets);
    let option: ProposalOption | undefined;
    if (candidates.length) {
      const { w, it } = candidates[0];
      option = { label: `Add a set to ${exName(ex, it.exerciseId)} (${it.sets} → ${it.sets + 1})`, changes: [{ type: 'setSets', workoutId: w.id, itemId: it.id, exerciseId: it.exerciseId, from: it.sets, to: it.sets + 1 }] };
    } else {
      const pick = Object.values(ex).find((x) => x.primary.includes(m) && x.type === 'weight' && !program.has(x.id) && !x.disliked && !x.unavailable);
      const w = [...version.workouts].sort((a, b) => a.items.length - b.items.length)[0];
      if (pick && w) {
        const item: TemplateItem = { id: uid(), exerciseId: pick.id, sets: 3, repMin: 10, repMax: 15, restSec: settings.defaultRest, perSide: pick.perSide };
        option = { label: `Add ${pick.name} (3 × 10–15) to ${w.name}`, changes: [{ type: 'addItem', workoutId: w.id, item }] };
      }
    }
    if (!option) continue;
    out.push(proposal(input, 'balance', key, `Bring up ${m}`, reason, option.changes.map((c) => ('workoutId' in c ? c.workoutId : '')).filter(Boolean), [option]));
  }
}

/** Merge the two most similar workouts into one so a 4-day split fits in 3 days. */
export function condenseWorkouts(version: ProgramVersion, ex: ExMap): { workouts: WorkoutTemplate[]; rotation: string[] } | undefined {
  const ws = version.rotation.map((id) => version.workouts.find((w) => w.id === id)!).filter(Boolean);
  if (ws.length < 4) return undefined;
  const muscles = (w: WorkoutTemplate) => new Set(w.items.flatMap((i) => ex[i.exerciseId]?.primary ?? []));
  let best: [number, number, number] = [0, 1, -1];
  for (let i = 0; i < ws.length; i++)
    for (let j = i + 1; j < ws.length; j++) {
      const a = muscles(ws[i]);
      const b = muscles(ws[j]);
      const overlap = [...a].filter((m) => b.has(m) && m !== 'cardio' && m !== 'core').length;
      if (overlap > best[2]) best = [i, j, overlap];
    }
  const [i, j] = best;
  const A = ws[i];
  const B = ws[j];
  const pickMain = (w: WorkoutTemplate) => w.items.filter((it) => ex[it.exerciseId]?.main).slice(0, 3);
  const pickAcc = (w: WorkoutTemplate) => w.items.filter((it) => !ex[it.exerciseId]?.main && !it.workSec && !it.supersetGroup).slice(0, 1);
  const finisher = A.items.find((it) => it.workSec);
  const items = [...pickMain(A), ...pickMain(B), ...pickAcc(A), ...pickAcc(B), ...(finisher ? [finisher] : [])].map((it) => ({ ...it }));
  const merged: WorkoutTemplate = { id: `${A.id}${B.id}`, name: `${A.name.replace(/ \d$/, '')} (combined)`, items };
  const workouts = ws.filter((_, k) => k !== i && k !== j);
  workouts.splice(i, 0, merged);
  return { workouts, rotation: workouts.map((w) => w.id) };
}

export function scheduleRules(input: CoachInput, out: Proposal[], ctx: { checkin?: CheckIn }) {
  const { version, sessions, settings, ex, proposals, now } = input;
  if (version.deload) return;
  const done = sessions.filter((s) => s.status === 'done');
  const weekStart = startOfWeek(now);
  const enoughHistory = done.some((s) => s.startedAt < weekStart - 3 * WEEK + DAY);
  const days = (from: number, to: number) => new Set(done.filter((s) => s.startedAt >= from && s.startedAt < to).map((s) => startOfDay(s.startedAt))).size;
  const avg = enoughHistory ? (days(weekStart - 3 * WEEK, weekStart) / 3) : undefined;

  if (version.condensedFrom) {
    const more = (ctx.checkin && ctx.checkin.daysAvailable >= 4) || (avg !== undefined && avg >= 3.8);
    if (!more) return;
    const key = `expand:${version.condensedFrom}`;
    if (isBlocked(key, proposals, settings, now)) return;
    out.push(
      proposal(input, 'schedule', key, 'Go back to your full rotation', ctx.checkin && ctx.checkin.daysAvailable >= 4 ? `You said you can train ${ctx.checkin.daysAvailable} days next week.` : `You've averaged ${avg!.toFixed(1)} training days a week lately.`, version.rotation, [
        { label: 'Restore the full rotation', changes: [{ type: 'restoreVersion', versionId: version.condensedFrom }] }
      ])
    );
    return;
  }
  if (version.rotation.length < 4) return;
  const fewer = (ctx.checkin && ctx.checkin.daysAvailable <= 3) || (avg !== undefined && avg < Math.min(settings.plannedDaysPerWeek, version.rotation.length) - 0.5);
  if (!fewer) return;
  const c = condenseWorkouts(version, ex);
  if (!c) return;
  const key = `condense:${version.id}`;
  if (isBlocked(key, proposals, settings, now)) return;
  const why = ctx.checkin && ctx.checkin.daysAvailable <= 3 ? `You said you can train ${ctx.checkin.daysAvailable} days next week.` : `You've averaged ${avg!.toFixed(1)} training days a week over the last 3 weeks, but your rotation has ${version.rotation.length} workouts.`;
  out.push(
    proposal(input, 'schedule', key, `Switch to a ${c.rotation.length}-day rotation`, `${why} Combining your two most similar workouts keeps every muscle group covered each cycle. You can switch back any time.`, version.rotation, [
      { label: `Use the ${c.rotation.length}-day rotation`, changes: [{ type: 'condense', ...c }] }
    ])
  );
}

/** Pending proposals that no longer match the current program. */
export function staleProposals(version: ProgramVersion, proposals: Proposal[]): number[] {
  const out: number[] = [];
  for (const p of proposals) {
    if ((p.status !== 'pending' && p.status !== 'snoozed') || p.id === undefined) continue;
    let stale = false;
    if (p.kind === 'block' && !p.key.endsWith(`:${version.blockNumber + 1}`)) stale = true;
    if (p.kind === 'deload' && version.deload) stale = true;
    if (p.kind === 'endDeload' && !version.deload) stale = true;
    for (const c of p.options.flatMap((o) => o.changes)) {
      if (!('itemId' in c)) continue;
      const it = version.workouts.find((w) => w.id === c.workoutId)?.items.find((i) => i.id === c.itemId);
      const exId = c.type === 'swap' ? c.from : c.exerciseId;
      if (!it || (it.exerciseId !== exId && !(p.kind === 'block'))) stale = true;
    }
    if (stale) out.push(p.id);
  }
  return out;
}

export function runCoach(input: CoachInput): CoachResult {
  const { now, proposals, checkins } = input;
  const wake = proposals.filter((p) => p.status === 'snoozed' && (p.snoozeUntil ?? 0) <= now && p.id !== undefined).map((p) => p.id!);
  const supersede = staleProposals(input.version, proposals);
  // Treat woken/superseded proposals with their new status for dedupe purposes.
  const live: Proposal[] = proposals.map((p) =>
    p.id !== undefined && supersede.includes(p.id) ? { ...p, status: 'superseded' } : p.id !== undefined && wake.includes(p.id) ? { ...p, status: 'pending' } : p
  );
  const ci = { ...input, proposals: live };
  const checkin = recentCheckIn(checkins, now, 7);
  const ctx = { pain: checkin?.pain ?? [], unavailable: checkin?.unavailable ?? [], checkin };
  const out: Proposal[] = [];
  const touched = new Set<string>();
  deloadRules(ci, out, ctx);
  if (!input.version.deload) {
    blockRules(ci, out, ctx);
    painAndSkipRules(ci, out, touched, ctx);
    progressionRules(ci, out, touched);
    plateauRules(ci, out, touched, ctx);
    balanceRules(ci, out, touched);
  }
  scheduleRules(ci, out, ctx);
  // If a block change is on offer, hold back per-exercise tweaks on items the block rewrites.
  const block = out.find((p) => p.kind === 'block');
  const blockItems = new Set(block ? block.options[0].changes.flatMap((c) => ('itemId' in c ? [c.itemId] : [])) : []);
  const create = out.filter(
    (p) => !['increase', 'plateau', 'struggle'].includes(p.kind) || !p.options.some((o) => o.changes.some((c) => 'itemId' in c && blockItems.has(c.itemId)))
  );
  return { create, supersede, wake };
}
