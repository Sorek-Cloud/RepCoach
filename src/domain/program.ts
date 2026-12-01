import type { Change, Exercise, ProgramVersion, Session, TemplateItem, WorkoutTemplate } from './types';

export type ExMap = Record<string, Exercise>;

export function uid(prefix = 'i'): string {
  return prefix + Math.random().toString(36).slice(2, 9);
}

export function cloneWorkouts(ws: WorkoutTemplate[]): WorkoutTemplate[] {
  return JSON.parse(JSON.stringify(ws));
}

function findItem(ws: WorkoutTemplate[], workoutId: string, itemId: string): TemplateItem | undefined {
  return ws.find((w) => w.id === workoutId)?.items.find((i) => i.id === itemId);
}

export function exName(ex: ExMap, id: string): string {
  return ex[id]?.name ?? id;
}

export function repLabel(item: Pick<TemplateItem, 'repMin' | 'repMax' | 'toFailure'>): string {
  if (item.toFailure) return 'to failure';
  if (item.repMin === undefined) return '';
  return item.repMin === item.repMax || item.repMax === undefined ? `${item.repMin}` : `${item.repMin}–${item.repMax}`;
}

export function targetLabel(item: TemplateItem, ex: Exercise | undefined, unit: string): string {
  if (ex?.type === 'interval' || item.workSec) {
    return `${item.sets} rounds × ${item.workSec ?? 30}s on / ${item.offSec ?? 30}s off`;
  }
  let s = `${item.sets} × ${repLabel(item)}${item.perSide ? ' per leg' : ''}`;
  if (item.targetWeight) s += ` @ ${item.targetWeight} ${unit}`;
  return s;
}

export function describeChange(c: Change, ex: ExMap, unit = 'lb'): string {
  switch (c.type) {
    case 'setWeight':
      return `${exName(ex, c.exerciseId)}: ${c.from ? `${c.from} → ` : ''}${c.to} ${unit}`;
    case 'setReps':
      return `${exName(ex, c.exerciseId)}: reps ${c.fromMin !== undefined ? `${repLabel({ repMin: c.fromMin, repMax: c.fromMax })} → ` : ''}${repLabel({ repMin: c.toMin, repMax: c.toMax })}`;
    case 'setSets':
      return `${exName(ex, c.exerciseId)}: ${c.from} → ${c.to} sets`;
    case 'setRest':
      return `${exName(ex, c.exerciseId)}: rest ${c.from}s → ${c.to}s`;
    case 'setWork':
      return `${exName(ex, c.exerciseId)}: work interval ${c.from}s → ${c.to}s`;
    case 'swap':
      return `Swap ${exName(ex, c.from)} → ${exName(ex, c.to)}`;
    case 'addItem':
      return `Add ${exName(ex, c.item.exerciseId)} (${c.item.sets} × ${repLabel(c.item)}) to workout ${c.workoutId}`;
    case 'startBlock':
      return `Start Block ${c.blockNumber}`;
    case 'startDeload':
      return 'Start a 1-week deload';
    case 'endDeload':
      return 'End deload and return to normal training';
    case 'condense':
      return `Switch to a ${c.rotation.length}-day rotation: ${c.workouts.map((w) => w.name).join(', ')}`;
    case 'restoreVersion':
      return 'Restore your previous full rotation';
    case 'noop':
      return 'Keep everything as it is';
  }
}

/** Apply changes to a version and return the next version (without id). */
export function applyChanges(
  base: ProgramVersion,
  changes: Change[],
  ctx: { now: number; nextNumber: number; label?: string; source?: ProgramVersion['source']; versions?: ProgramVersion[]; ex: ExMap; unit?: string }
): ProgramVersion {
  let workouts = cloneWorkouts(base.workouts);
  let rotation = [...base.rotation];
  const next: ProgramVersion = {
    ...base,
    id: undefined,
    number: ctx.nextNumber,
    createdAt: ctx.now,
    label: ctx.label ?? base.label,
    changelog: [],
    source: ctx.source ?? 'coach'
  };

  for (const c of changes) {
    switch (c.type) {
      case 'setWeight': {
        const it = findItem(workouts, c.workoutId, c.itemId);
        if (it) it.targetWeight = c.to;
        break;
      }
      case 'setReps': {
        const it = findItem(workouts, c.workoutId, c.itemId);
        if (it) {
          it.repMin = c.toMin;
          it.repMax = c.toMax;
          it.toFailure = false;
        }
        break;
      }
      case 'setSets': {
        const it = findItem(workouts, c.workoutId, c.itemId);
        if (it) {
          it.sets = c.to;
          // keep superset partners in step
          if (it.supersetGroup) {
            workouts.find((w) => w.id === c.workoutId)!.items.forEach((o) => {
              if (o.supersetGroup === it.supersetGroup) o.sets = c.to;
            });
          }
        }
        break;
      }
      case 'setRest': {
        const it = findItem(workouts, c.workoutId, c.itemId);
        if (it) it.restSec = c.to;
        break;
      }
      case 'setWork': {
        const it = findItem(workouts, c.workoutId, c.itemId);
        if (it) it.workSec = c.to;
        break;
      }
      case 'swap': {
        const it = findItem(workouts, c.workoutId, c.itemId);
        if (it) {
          const toEx = ctx.ex[c.to];
          it.exerciseId = c.to;
          it.perSide = toEx?.perSide ?? false;
          delete it.targetWeight; // a new exercise needs a new working weight
          Object.assign(it, c.newTarget ?? {});
        }
        break;
      }
      case 'addItem': {
        const w = workouts.find((x) => x.id === c.workoutId);
        if (w) {
          // insert before conditioning finisher if there is one
          const idx = w.items.findIndex((i) => i.workSec);
          if (idx >= 0) w.items.splice(idx, 0, c.item);
          else w.items.push(c.item);
        }
        break;
      }
      case 'startBlock':
        next.blockNumber = c.blockNumber;
        next.blockStart = ctx.now;
        next.phase = c.phase;
        next.label = `Block ${c.blockNumber}`;
        delete next.deload;
        break;
      case 'startDeload':
        next.deload = { start: ctx.now, restoreVersionId: base.id! };
        next.label = `${base.label} · Deload`;
        break;
      case 'endDeload':
      case 'restoreVersion': {
        const targetId = c.type === 'endDeload' ? base.deload?.restoreVersionId : c.versionId;
        const target = ctx.versions?.find((v) => v.id === targetId);
        if (target) {
          workouts = cloneWorkouts(target.workouts);
          rotation = [...target.rotation];
          next.label = target.label;
          next.blockNumber = target.blockNumber;
          next.blockStart = target.blockStart;
          next.phase = target.phase;
          delete next.condensedFrom;
        }
        delete next.deload;
        break;
      }
      case 'condense':
        next.condensedFrom = base.id;
        workouts = cloneWorkouts(c.workouts);
        rotation = [...c.rotation];
        break;
      case 'noop':
        break;
    }
    next.changelog.push(describeChange(c, ctx.ex, ctx.unit));
  }
  next.workouts = workouts;
  next.rotation = rotation;
  return next;
}

export function rollbackTo(target: ProgramVersion, ctx: { now: number; nextNumber: number }): ProgramVersion {
  return {
    ...target,
    id: undefined,
    number: ctx.nextNumber,
    createdAt: ctx.now,
    changelog: [`Rolled back to version ${target.number} (${target.label})`],
    workouts: cloneWorkouts(target.workouts),
    rotation: [...target.rotation],
    source: 'rollback'
  };
}

/** The next workout id in the rotation, based on the last finished session. */
export function nextWorkoutId(version: ProgramVersion, sessions: Session[]): string {
  const done = sessions.filter((s) => s.status === 'done').sort((a, b) => b.startedAt - a.startedAt);
  const last = done.find((s) => version.rotation.includes(s.workoutId));
  if (!last) return version.rotation[0];
  const idx = version.rotation.indexOf(last.workoutId);
  return version.rotation[(idx + 1) % version.rotation.length];
}

/** Diff two workout sets into human-readable lines (used for manual edits). */
export function diffWorkouts(a: WorkoutTemplate[], b: WorkoutTemplate[], ex: ExMap): string[] {
  const lines: string[] = [];
  for (const wb of b) {
    const wa = a.find((w) => w.id === wb.id);
    if (!wa) {
      lines.push(`Added workout ${wb.name}`);
      continue;
    }
    if (wa.name !== wb.name) lines.push(`Renamed ${wa.name} → ${wb.name}`);
    for (const ib of wb.items) {
      const ia = wa.items.find((i) => i.id === ib.id);
      if (!ia) {
        lines.push(`${wb.name}: added ${exName(ex, ib.exerciseId)}`);
        continue;
      }
      if (ia.exerciseId !== ib.exerciseId) lines.push(`${wb.name}: ${exName(ex, ia.exerciseId)} → ${exName(ex, ib.exerciseId)}`);
      const fields: (keyof TemplateItem)[] = ['sets', 'repMin', 'repMax', 'toFailure', 'restSec', 'targetWeight', 'workSec', 'offSec', 'supersetGroup'];
      const changed = fields.filter((f) => (ia[f] ?? null) !== (ib[f] ?? null));
      if (changed.length) lines.push(`${wb.name}: ${exName(ex, ib.exerciseId)} updated (${changed.join(', ')})`);
    }
    for (const ia of wa.items) if (!wb.items.find((i) => i.id === ia.id)) lines.push(`${wb.name}: removed ${exName(ex, ia.exerciseId)}`);
    const orderA = wa.items.map((i) => i.id).filter((id) => wb.items.some((x) => x.id === id));
    const orderB = wb.items.map((i) => i.id).filter((id) => wa.items.some((x) => x.id === id));
    if (orderA.join() !== orderB.join()) lines.push(`${wb.name}: reordered exercises`);
  }
  for (const wa of a) if (!b.find((w) => w.id === wa.id)) lines.push(`Removed workout ${wa.name}`);
  return lines;
}
