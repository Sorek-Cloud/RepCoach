import { db, getActiveVersion, getSettings, nextVersionNumber, saveNewVersion } from './db';
import { runCoach, staleProposals } from '../domain/coach';
import { applyChanges, diffWorkouts, rollbackTo, uid, type ExMap } from '../domain/program';
import {
  absorbEntry,
  computeRecords,
  detectSetPRs,
  doneSets,
  hasHistory,
  lastEntry,
  WEEK,
  DAY,
  emptyRecords
} from '../domain/calc';
import { generateFakeHistory } from '../domain/fakeHistory';
import type { Change, CheckIn, Proposal, RejectReason, Session, SessionEntry, SetLog, TemplateItem, WorkoutTemplate } from '../domain/types';

export async function exMap(): Promise<ExMap> {
  const all = await db.exercises.toArray();
  return Object.fromEntries(all.map((e) => [e.id, e]));
}

// ---------------------------------------------------------------- coach

export async function runCoachNow(): Promise<Proposal[]> {
  const [version, versions, sessions, proposals, checkins, settings, ex] = await Promise.all([
    getActiveVersion(),
    db.versions.toArray(),
    db.sessions.toArray(),
    db.proposals.toArray(),
    db.checkins.toArray(),
    getSettings(),
    exMap()
  ]);
  const res = runCoach({ version, versions, sessions, proposals, checkins, settings, ex, now: Date.now() });
  await db.transaction('rw', db.proposals, async () => {
    for (const id of res.supersede) await db.proposals.update(id, { status: 'superseded', resolvedAt: Date.now() });
    for (const id of res.wake) await db.proposals.update(id, { status: 'pending', snoozeUntil: undefined });
    for (const p of res.create) p.id = await db.proposals.add(p);
  });
  await db.meta.put({ key: 'lastCoachRun', value: Date.now() });
  return res.create;
}

async function markStale() {
  const version = await getActiveVersion();
  const ids = staleProposals(version, await db.proposals.toArray());
  for (const id of ids) await db.proposals.update(id, { status: 'superseded', resolvedAt: Date.now() });
}

export async function acceptProposal(id: number, changes: Change[]): Promise<void> {
  const p = await db.proposals.get(id);
  if (!p) return;
  const [base, versions, settings, ex] = await Promise.all([getActiveVersion(), db.versions.toArray(), getSettings(), exMap()]);
  const real = changes.filter((c) => c.type !== 'noop');
  if (real.length) {
    const next = applyChanges(base, real, { now: Date.now(), nextNumber: await nextVersionNumber(), source: 'coach', versions, ex, unit: settings.unit });
    next.changelog = [`Coach: ${p.title}`, ...next.changelog];
    await saveNewVersion(next);
  }
  await db.proposals.update(id, { status: 'accepted', resolvedAt: Date.now(), options: [{ label: 'Accepted', changes }] });
  await markStale();
}

export async function rejectProposal(id: number, reason?: RejectReason): Promise<void> {
  const p = await db.proposals.get(id);
  if (!p) return;
  await db.proposals.update(id, { status: 'rejected', resolvedAt: Date.now(), rejectReason: reason });
  if (reason === 'dislike' || reason === 'equipment') {
    const targets = new Set(p.options.flatMap((o) => o.changes.flatMap((c) => (c.type === 'swap' ? [c.to] : c.type === 'addItem' ? [c.item.exerciseId] : []))));
    for (const exId of targets) await db.exercises.update(exId, reason === 'dislike' ? { disliked: true } : { unavailable: true });
  }
}

export async function snoozeProposal(id: number): Promise<void> {
  await db.proposals.update(id, { status: 'snoozed', snoozeUntil: Date.now() + 7 * DAY });
}

export async function saveCheckIn(c: CheckIn): Promise<Proposal[]> {
  await db.checkins.add(c);
  const s = await getSettings();
  if (s.goal !== c.goal) await db.settings.update('main', { goal: c.goal });
  return runCoachNow();
}

// ---------------------------------------------------------------- program

export async function rollbackToVersion(versionId: number): Promise<void> {
  const target = await db.versions.get(versionId);
  if (!target) return;
  await saveNewVersion(rollbackTo(target, { now: Date.now(), nextNumber: await nextVersionNumber() }));
  await markStale();
}

export async function saveManualEdit(workouts: WorkoutTemplate[], rotation: string[]): Promise<boolean> {
  const base = await getActiveVersion();
  const ex = await exMap();
  const lines = diffWorkouts(base.workouts, workouts, ex);
  if (base.rotation.join() !== rotation.join()) lines.push(`Rotation: ${rotation.join(' → ')}`);
  if (!lines.length) return false;
  await saveNewVersion({
    ...base,
    id: undefined,
    createdAt: Date.now(),
    changelog: lines,
    workouts,
    rotation,
    source: 'manual'
  });
  await markStale();
  return true;
}

// ---------------------------------------------------------------- sessions

export function makeEntry(item: TemplateItem, sessions: Session[], key = item.id): SessionEntry {
  const last = lastEntry(sessions, item.exerciseId);
  const lastSets = last ? doneSets(last) : [];
  const sets: SetLog[] = Array.from({ length: item.sets }, (_, i) => {
    const prev = lastSets[i] ?? lastSets[lastSets.length - 1];
    if (item.workSec) return { done: false, durationSec: item.workSec };
    return {
      done: false,
      weight: item.targetWeight ?? prev?.weight,
      reps: item.toFailure ? prev?.reps : (prev?.reps ?? item.repMin)
    };
  });
  // Clamp pre-filled reps into the target range so last time's misses don't stick.
  if (!item.toFailure && item.repMin !== undefined) sets.forEach((s) => s.reps !== undefined && (s.reps = Math.max(item.repMin!, Math.min(item.repMax ?? s.reps, s.reps))));
  return { key, itemId: item.id, exerciseId: item.exerciseId, target: { ...item }, sets };
}

export async function startSession(workoutId: string): Promise<number> {
  const active = await db.sessions.where('status').equals('active').first();
  if (active) return active.id!;
  const version = await getActiveVersion();
  const tpl = version.workouts.find((w) => w.id === workoutId)!;
  const sessions = await db.sessions.where('status').equals('done').toArray();
  const s: Session = {
    programVersionId: version.id!,
    workoutId,
    workoutName: tpl.name,
    startedAt: Date.now(),
    status: 'active',
    entries: tpl.items.map((it) => makeEntry(it, sessions)),
    deload: !!version.deload
  };
  return db.sessions.add(s);
}

export async function finishSession(id: number, rpe?: number, notes?: string): Promise<{ prs: number; proposals: Proposal[] }> {
  const s = await db.sessions.get(id);
  if (!s) return { prs: 0, proposals: [] };
  const history = await db.sessions.where('status').equals('done').toArray();
  const ex = await exMap();
  let prs = 0;
  for (const e of s.entries) {
    const rec = history.length ? computeRecords(history, e.exerciseId) : emptyRecords();
    const had = hasHistory(history, e.exerciseId);
    const running = { ...rec, repsAtWeight: { ...rec.repsAtWeight } };
    e.sets.forEach((set) => {
      const found = detectSetPRs(running, set, ex[e.exerciseId], had);
      set.pr = found.length ? found : undefined;
      if (found.length) prs++;
      if (set.done) absorbEntry(running, { ...e, sets: [set] });
    });
  }
  await db.sessions.update(id, { ...s, status: 'done', endedAt: Date.now(), rpe, notes });
  const settings = await getSettings();
  const proposals = settings.coachTiming === 'afterWorkout' ? await runCoachNow() : [];
  return { prs, proposals };
}

export async function discardSession(id: number) {
  await db.sessions.delete(id);
}

// ---------------------------------------------------------------- backup

function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = rej;
    r.readAsDataURL(b);
  });
}

async function dataUrlToBlob(u: string): Promise<Blob> {
  return (await fetch(u)).blob();
}

export async function exportJSON(): Promise<string> {
  const photos = await db.photos.toArray();
  const data = {
    app: 'RepCoach',
    exportedAt: new Date().toISOString(),
    version: 1,
    exercises: await db.exercises.toArray(),
    versions: await db.versions.toArray(),
    sessions: await db.sessions.toArray(),
    proposals: await db.proposals.toArray(),
    checkins: await db.checkins.toArray(),
    settings: await db.settings.toArray(),
    meta: await db.meta.toArray(),
    bodyMetrics: await db.bodyMetrics.toArray(),
    photos: await Promise.all(photos.map(async (p) => ({ ...p, blob: await blobToDataUrl(p.blob) }))),
    trainerThreads: await db.trainerThreads.toArray()
  };
  return JSON.stringify(data);
}

export async function importJSON(text: string): Promise<void> {
  const d = JSON.parse(text);
  if (d.app !== 'RepCoach') throw new Error('This file is not a RepCoach backup.');
  const photos = await Promise.all((d.photos ?? []).map(async (p: { blob: string }) => ({ ...p, blob: await dataUrlToBlob(p.blob) })));
  const tables = [db.exercises, db.versions, db.sessions, db.proposals, db.checkins, db.settings, db.meta, db.bodyMetrics, db.photos, db.trainerThreads];
  await db.transaction('rw', tables, async () => {
    await Promise.all(tables.map((t) => t.clear()));
    await db.exercises.bulkPut(d.exercises);
    await db.versions.bulkPut(d.versions);
    await db.sessions.bulkPut(d.sessions);
    await db.proposals.bulkPut(d.proposals);
    await db.checkins.bulkPut(d.checkins);
    await db.settings.bulkPut(d.settings);
    await db.meta.bulkPut(d.meta);
    await db.bodyMetrics.bulkPut(d.bodyMetrics ?? []);
    await db.photos.bulkPut(photos);
    await db.trainerThreads.bulkPut(d.trainerThreads ?? []);
  });
}

export async function exportCSV(): Promise<string> {
  const ex = await exMap();
  const sessions = (await db.sessions.where('status').equals('done').toArray()).sort((a, b) => a.startedAt - b.startedAt);
  const rows = [['date', 'workout', 'exercise', 'set', 'weight', 'reps', 'duration_sec', 'distance', 'calories', 'pr', 'session_rpe', 'notes']];
  const q = (v: unknown) => {
    const s = v === undefined || v === null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  for (const s of sessions) {
    const date = new Date(s.startedAt).toISOString().slice(0, 16).replace('T', ' ');
    for (const e of s.entries) {
      if (e.skipped) continue;
      doneSets(e).forEach((set, i) =>
        rows.push([date, s.workoutName, ex[e.exerciseId]?.name ?? e.exerciseId, String(i + 1), String(set.weight ?? ''), String(set.reps ?? ''), String(set.durationSec ?? ''), String(set.distance ?? ''), String(set.calories ?? ''), (set.pr ?? []).join('; '), String(s.rpe ?? ''), e.notes ?? ''])
      );
    }
  }
  return rows.map((r) => r.map(q).join(',')).join('\n');
}

export function download(name: string, text: string, type: string) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ---------------------------------------------------------------- developer

export async function generateFakeData(): Promise<number> {
  const version = await getActiveVersion();
  const now = Date.now();
  const back = now - 13 * WEEK;
  await db.versions.update(version.id!, { blockStart: back, createdAt: back });
  const ex = await exMap();
  const sessions = generateFakeHistory({ ...version, blockStart: back }, ex, now);
  await db.sessions.bulkAdd(sessions);
  // Fake body stats too
  const metrics = Array.from({ length: 12 }, (_, i) => ({
    date: back + (i + 1) * WEEK,
    weight: Math.round((192 - i * 0.6 + (i % 3) * 0.3) * 10) / 10,
    bodyFat: Math.round((21 - i * 0.25) * 10) / 10,
    measurements: { waist: Math.round((36 - i * 0.12) * 10) / 10, chest: Math.round((41 + i * 0.05) * 10) / 10, 'bicep R': Math.round((14.5 + i * 0.04) * 10) / 10 }
  }));
  await db.bodyMetrics.bulkAdd(metrics);
  await runCoachNow();
  return sessions.length;
}

export async function resetAll() {
  await db.delete();
  location.reload();
}

export { uid };
