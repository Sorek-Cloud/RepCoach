import Dexie, { type Table } from 'dexie';
import { buildLibrary } from '../domain/library';
import { DEFAULT_SETTINGS, seedProgram } from '../domain/seed';
/** One AI-trainer conversation. `messages` is the raw Messages API history, kept unchanged. */
export interface TrainerThread {
  id?: number;
  createdAt: number;
  updatedAt: number;
  messages: unknown[];
  cost: number;
}

import type { BodyMetric, CheckIn, Exercise, ProgramVersion, ProgressPhoto, Proposal, Session, Settings } from '../domain/types';

export class RepDB extends Dexie {
  exercises!: Table<Exercise, string>;
  versions!: Table<ProgramVersion, number>;
  sessions!: Table<Session, number>;
  proposals!: Table<Proposal, number>;
  checkins!: Table<CheckIn, number>;
  settings!: Table<Settings, string>;
  meta!: Table<{ key: string; value: unknown }, string>;
  bodyMetrics!: Table<BodyMetric, number>;
  photos!: Table<ProgressPhoto, number>;
  trainerThreads!: Table<TrainerThread, number>;

  constructor() {
    super('repcoach');
    this.version(1).stores({
      exercises: 'id, name',
      versions: '++id, number, createdAt',
      sessions: '++id, startedAt, status, workoutId',
      proposals: '++id, status, key, createdAt',
      checkins: '++id, date',
      settings: 'id',
      meta: 'key',
      bodyMetrics: '++id, date',
      photos: '++id, date'
    });
    this.version(2).stores({ trainerThreads: '++id, updatedAt' });
  }
}

export const db = new RepDB();

/** First-run setup: library, Block 1, settings. Safe to call repeatedly. */
export async function ensureSeeded(): Promise<void> {
  await db.transaction('rw', db.exercises, db.versions, db.settings, db.meta, async () => {
    const seeded = await db.meta.get('seeded');
    if (seeded) {
      // Add any library exercises introduced by app updates.
      const existing = new Set(await db.exercises.toCollection().primaryKeys());
      const missing = buildLibrary().filter((e) => !existing.has(e.id));
      if (missing.length) await db.exercises.bulkAdd(missing);
      return;
    }
    await db.exercises.bulkPut(buildLibrary());
    const id = await db.versions.add(seedProgram());
    await db.meta.put({ key: 'activeVersion', value: id });
    await db.settings.put({ ...DEFAULT_SETTINGS });
    await db.meta.put({ key: 'seeded', value: true });
  });
}

export async function getSettings(): Promise<Settings> {
  return (await db.settings.get('main')) ?? { ...DEFAULT_SETTINGS };
}

export async function activeVersionId(): Promise<number> {
  const m = await db.meta.get('activeVersion');
  if (m) return m.value as number;
  const last = await db.versions.orderBy('number').last();
  return last!.id!;
}

export async function getActiveVersion(): Promise<ProgramVersion> {
  return (await db.versions.get(await activeVersionId()))!;
}

export async function saveNewVersion(v: ProgramVersion): Promise<number> {
  return db.transaction('rw', db.versions, db.meta, async () => {
    const last = await db.versions.orderBy('number').last();
    const id = await db.versions.add({ ...v, id: undefined, number: (last?.number ?? 0) + 1 });
    await db.meta.put({ key: 'activeVersion', value: id });
    return id;
  });
}

export async function nextVersionNumber(): Promise<number> {
  const last = await db.versions.orderBy('number').last();
  return (last?.number ?? 0) + 1;
}
