export type Muscle =
  | 'quads'
  | 'hamstrings'
  | 'glutes'
  | 'calves'
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'biceps'
  | 'triceps'
  | 'core'
  | 'cardio';

export const MUSCLES: Muscle[] = [
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'core'
];

export type Pattern =
  | 'squat'
  | 'hinge'
  | 'lunge'
  | 'horizontal-push'
  | 'horizontal-pull'
  | 'vertical-push'
  | 'vertical-pull'
  | 'isolation'
  | 'core'
  | 'conditioning';

export type Equipment =
  | 'barbell'
  | 'dumbbell'
  | 'machine'
  | 'cable'
  | 'bodyweight'
  | 'kettlebell'
  | 'bench'
  | 'pull-up bar'
  | 'cardio machine'
  | 'other';

export const EQUIPMENT: Equipment[] = [
  'barbell',
  'dumbbell',
  'machine',
  'cable',
  'kettlebell',
  'bench',
  'pull-up bar',
  'cardio machine',
  'other'
];

export type ExerciseType = 'weight' | 'bodyweight' | 'interval' | 'cardio';

export interface Exercise {
  id: string;
  name: string;
  type: ExerciseType;
  equipment: Equipment[];
  primary: Muscle[];
  secondary: Muscle[];
  pattern: Pattern;
  /** Main compound lift: kept across blocks, rep scheme cycles. */
  main?: boolean;
  /** Heavy lower-body barbell lift: bigger weight jumps. */
  bigLift?: boolean;
  perSide?: boolean;
  alternatives: string[];
  custom?: boolean;
  disliked?: boolean;
  unavailable?: boolean;
}

export interface TemplateItem {
  id: string;
  exerciseId: string;
  sets: number;
  repMin?: number;
  repMax?: number;
  toFailure?: boolean;
  perSide?: boolean;
  /** Rest after each set (or after each superset round). */
  restSec: number;
  targetWeight?: number;
  /** Interval exercises: seconds of work and rest within a round. */
  workSec?: number;
  offSec?: number;
  supersetGroup?: string;
  notes?: string;
}

export interface WorkoutTemplate {
  id: string;
  name: string;
  items: TemplateItem[];
}

export interface ProgramVersion {
  id?: number;
  number: number;
  createdAt: number;
  label: string;
  changelog: string[];
  workouts: WorkoutTemplate[];
  rotation: string[];
  blockNumber: number;
  blockStart: number;
  /** Index into the goal's phase list (0 = first phase). */
  phase: number;
  deload?: { start: number; restoreVersionId: number };
  /** Saved 4-day setup when a condensed rotation is in use. */
  condensedFrom?: number;
  source: 'seed' | 'coach' | 'manual' | 'rollback';
}

export interface SetLog {
  weight?: number;
  reps?: number;
  done: boolean;
  /** Interval/cardio. */
  durationSec?: number;
  distance?: number;
  calories?: number;
  pr?: string[];
}

export interface SessionEntry {
  key: string;
  itemId?: string;
  exerciseId: string;
  target: TemplateItem;
  sets: SetLog[];
  skipped?: boolean;
  pain?: boolean;
  notes?: string;
  swappedFrom?: string;
  /** Bodyweight exercise logged with added weight. */
  addWeight?: boolean;
}

export interface Session {
  id?: number;
  programVersionId: number;
  workoutId: string;
  workoutName: string;
  startedAt: number;
  endedAt?: number;
  status: 'active' | 'done';
  entries: SessionEntry[];
  notes?: string;
  rpe?: number;
  deload?: boolean;
}

export type Goal = 'muscle' | 'strength' | 'fatloss' | 'general';

export type BodyArea = 'knee' | 'lower back' | 'shoulder' | 'elbow' | 'wrist' | 'hip' | 'neck' | 'ankle';
export const BODY_AREAS: BodyArea[] = ['knee', 'lower back', 'shoulder', 'elbow', 'wrist', 'hip', 'neck', 'ankle'];

export interface CheckIn {
  id?: number;
  date: number;
  energy: number;
  pain: BodyArea[];
  unavailable: Equipment[];
  goal: Goal;
  daysAvailable: number;
  notes?: string;
}

export type Change =
  | { type: 'setWeight'; workoutId: string; itemId: string; exerciseId: string; from?: number; to: number }
  | {
      type: 'setReps';
      workoutId: string;
      itemId: string;
      exerciseId: string;
      fromMin?: number;
      fromMax?: number;
      toMin: number;
      toMax: number;
    }
  | { type: 'setSets'; workoutId: string; itemId: string; exerciseId: string; from: number; to: number }
  | { type: 'setRest'; workoutId: string; itemId: string; exerciseId: string; from: number; to: number }
  | { type: 'setWork'; workoutId: string; itemId: string; exerciseId: string; from: number; to: number }
  | {
      type: 'swap';
      workoutId: string;
      itemId: string;
      from: string;
      to: string;
      newTarget?: Partial<TemplateItem>;
    }
  | { type: 'addItem'; workoutId: string; item: TemplateItem }
  | { type: 'startBlock'; blockNumber: number; phase: number }
  | { type: 'startDeload' }
  | { type: 'endDeload' }
  | { type: 'condense'; workouts: WorkoutTemplate[]; rotation: string[] }
  | { type: 'restoreVersion'; versionId: number }
  | { type: 'noop' };

export interface ProposalOption {
  label: string;
  changes: Change[];
}

export type ProposalKind =
  | 'increase'
  | 'struggle'
  | 'plateau'
  | 'block'
  | 'deload'
  | 'endDeload'
  | 'pain'
  | 'skip'
  | 'balance'
  | 'schedule'
  | 'equipment'
  | 'trainer';

export type ProposalStatus = 'pending' | 'accepted' | 'rejected' | 'snoozed' | 'superseded';

export type RejectReason = 'dislike' | 'equipment' | 'injury' | 'not now' | 'other';

export interface Proposal {
  id?: number;
  key: string;
  kind: ProposalKind;
  title: string;
  reason: string;
  workouts: string[];
  options: ProposalOption[];
  status: ProposalStatus;
  createdAt: number;
  baseVersionId: number;
  snoozeUntil?: number;
  resolvedAt?: number;
  rejectReason?: RejectReason;
  /** Numeric signal at creation; used to tell when data changed significantly. */
  signal?: number;
}

export interface Settings {
  id: 'main';
  unit: 'lb' | 'kg';
  defaultRest: number;
  sound: boolean;
  theme: 'dark' | 'light';
  coachTiming: 'afterWorkout' | 'weekly';
  checkInDay: number; // 0 = Sunday
  blockWeeks: number;
  deloadEveryWeeks: number;
  smallIncrement: number;
  bigIncrement: number;
  progressSessions: number;
  struggleSessions: number;
  plateauSessions: number;
  rejectCooldownDays: number;
  goal: Goal;
  plannedDaysPerWeek: number;
  scheduleMode: 'rotation' | 'weekly';
  schedule: Record<number, string | null>;
  devUnlocked?: boolean;
  /** Body-weight goal, in the same unit as `unit`. */
  goalWeight?: number;
  /** Optional target date for the body-weight goal. */
  goalDate?: number;
  /** Opt-in AI trainer (sends data to Anthropic when used). Off by default. */
  trainerEnabled?: boolean;
}

export interface BodyMetric {
  id?: number;
  date: number;
  weight?: number;
  bodyFat?: number;
  measurements: Record<string, number>;
}

export interface ProgressPhoto {
  id?: number;
  date: number;
  pose: 'front' | 'side' | 'back';
  blob: Blob;
}

export const MEASUREMENTS = [
  'neck',
  'chest',
  'waist',
  'hips',
  'bicep L',
  'bicep R',
  'thigh L',
  'thigh R',
  'calves'
] as const;
