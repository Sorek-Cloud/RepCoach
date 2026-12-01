import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { DEFAULT_SETTINGS } from '../domain/seed';
import type { ExMap } from '../domain/program';
import type { ProgramVersion, Session, Settings } from '../domain/types';
import { useEffect, useState } from 'react';

export function useSettings(): Settings {
  return useLiveQuery(() => db.settings.get('main'), []) ?? DEFAULT_SETTINGS;
}

export function useActiveVersion(): ProgramVersion | undefined {
  return useLiveQuery(async () => {
    const m = await db.meta.get('activeVersion');
    return m ? db.versions.get(m.value as number) : db.versions.orderBy('number').last();
  }, []);
}

export function useExMap(): ExMap | undefined {
  return useLiveQuery(async () => Object.fromEntries((await db.exercises.toArray()).map((e) => [e.id, e])), []);
}

export function useDoneSessions(): Session[] | undefined {
  return useLiveQuery(() => db.sessions.where('status').equals('done').sortBy('startedAt'), []);
}

export function useActiveSession(): Session | undefined | null {
  const s = useLiveQuery(async () => (await db.sessions.where('status').equals('active').first()) ?? null, []);
  return s;
}

export function usePendingCount(): number {
  return useLiveQuery(() => db.proposals.where('status').equals('pending').count(), []) ?? 0;
}

export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
