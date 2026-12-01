import type { ProgramVersion, Settings, TemplateItem, WorkoutTemplate } from './types';

function w(
  id: string,
  exerciseId: string,
  sets: number,
  repMin: number,
  repMax: number,
  extra: Partial<TemplateItem> = {}
): TemplateItem {
  return { id, exerciseId, sets, repMin, repMax, restSec: 60, ...extra };
}

function interval(id: string, exerciseId: string, rounds: number): TemplateItem {
  return { id, exerciseId, sets: rounds, workSec: 30, offSec: 30, restSec: 30 };
}

export function seedWorkouts(): WorkoutTemplate[] {
  return [
    {
      id: 'A',
      name: 'Legs & Core',
      items: [
        w('A1', 'barbell-back-squat', 3, 12, 15),
        w('A2', 'db-walking-lunge', 3, 12, 15, { perSide: true }),
        w('A3', 'seated-leg-press', 3, 12, 12),
        w('A4', 'leg-extension', 3, 12, 15, { perSide: true }),
        w('A5', 'db-calf-raise', 3, 20, 20),
        w('A6', 'ab-wheel-rollout', 3, 12, 15),
        interval('A7', 'goblet-squat-press', 4)
      ]
    },
    {
      id: 'B',
      name: 'Upper Body 1',
      items: [
        w('B1', 'db-incline-bench', 3, 12, 15),
        w('B2', 'barbell-row', 3, 12, 15),
        w('B3', 'db-shoulder-press', 3, 12, 15),
        w('B4', 'bench-dip', 3, 15, 20),
        w('B5', 'face-pull', 3, 15, 15),
        w('B6', 'db-hammer-curl', 3, 12, 15),
        interval('B7', 'jump-rope', 4)
      ]
    },
    {
      id: 'C',
      name: 'Posterior Chain & Core',
      items: [
        w('C1', 'barbell-deadlift', 3, 12, 15),
        w('C2', 'db-step-up', 3, 20, 20, { perSide: true }),
        w('C3', 'barbell-hip-thrust', 3, 12, 15),
        w('C4', 'lying-ham-curl', 3, 20, 20),
        w('C5', 'decline-situp', 3, 15, 20),
        w('C6', 'hanging-leg-raise', 3, 15, 15),
        interval('C7', 'cycling', 4)
      ]
    },
    {
      id: 'D',
      name: 'Upper Body 2',
      items: [
        w('D1', 'db-bench-press', 3, 12, 15),
        { id: 'D2', exerciseId: 'pull-up', sets: 3, toFailure: true, restSec: 60 },
        w('D3', 'db-arnold-press', 3, 12, 15),
        w('D4', 'chest-supported-db-row', 3, 12, 15),
        w('D5', 'db-bicep-curl', 3, 12, 15),
        w('D6', 'rope-tricep-extension', 3, 15, 15),
        w('D7', 'db-lateral-raise', 3, 15, 15, { supersetGroup: 'S1', restSec: 0 }),
        w('D8', 'db-front-raise', 3, 15, 15, { supersetGroup: 'S1', restSec: 60 }),
        interval('D9', 'battle-rope-wave', 3)
      ]
    }
  ];
}

export function seedProgram(now = Date.now()): ProgramVersion {
  return {
    number: 1,
    createdAt: now,
    label: 'Block 1',
    changelog: ['Started Block 1 (imported from Trainerize)'],
    workouts: seedWorkouts(),
    rotation: ['A', 'B', 'C', 'D'],
    blockNumber: 1,
    blockStart: now,
    phase: 0,
    source: 'seed'
  };
}

export const DEFAULT_SETTINGS: Settings = {
  id: 'main',
  unit: 'lb',
  defaultRest: 60,
  sound: true,
  theme: 'dark',
  coachTiming: 'afterWorkout',
  checkInDay: 0,
  blockWeeks: 6,
  deloadEveryWeeks: 6,
  smallIncrement: 5,
  bigIncrement: 10,
  progressSessions: 2,
  struggleSessions: 2,
  plateauSessions: 3,
  rejectCooldownDays: 28,
  goal: 'muscle',
  plannedDaysPerWeek: 4,
  scheduleMode: 'rotation',
  schedule: { 0: null, 1: 'A', 2: 'B', 3: null, 4: 'C', 5: 'D', 6: null }
};
