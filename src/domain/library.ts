import type { BodyArea, Equipment, Exercise, ExerciseType, Muscle, Pattern } from './types';

type Def = [
  id: string,
  name: string,
  type: ExerciseType,
  equipment: Equipment[],
  primary: Muscle[],
  secondary: Muscle[],
  pattern: Pattern,
  flags?: { main?: boolean; bigLift?: boolean; perSide?: boolean }
];

const DEFS: Def[] = [
  // ---- Squat / quads
  ['barbell-back-squat', 'Barbell Back Squat', 'weight', ['barbell'], ['quads', 'glutes'], ['hamstrings', 'core'], 'squat', { main: true, bigLift: true }],
  ['front-squat', 'Barbell Front Squat', 'weight', ['barbell'], ['quads'], ['glutes', 'core'], 'squat', { main: true, bigLift: true }],
  ['hack-squat', 'Machine Hack Squat', 'weight', ['machine'], ['quads'], ['glutes'], 'squat', { main: true, bigLift: true }],
  ['smith-squat', 'Smith Machine Squat', 'weight', ['machine'], ['quads', 'glutes'], [], 'squat', { main: true, bigLift: true }],
  ['safety-bar-squat', 'Safety Bar Squat', 'weight', ['barbell'], ['quads', 'glutes'], ['core'], 'squat', { main: true, bigLift: true }],
  ['seated-leg-press', 'Seated Leg Press', 'weight', ['machine'], ['quads', 'glutes'], [], 'squat', { bigLift: true }],
  ['single-leg-press', 'Single Leg Press', 'weight', ['machine'], ['quads', 'glutes'], [], 'squat', { perSide: true }],
  ['goblet-squat', 'Dumbbell Goblet Squat', 'weight', ['dumbbell'], ['quads', 'glutes'], ['core'], 'squat'],
  ['heel-elevated-goblet-squat', 'Heel-Elevated Goblet Squat', 'weight', ['dumbbell'], ['quads'], ['glutes'], 'squat'],
  ['leg-extension', 'Machine Seated Leg Extension', 'weight', ['machine'], ['quads'], [], 'isolation'],
  ['single-leg-extension', 'Single Leg Extension', 'weight', ['machine'], ['quads'], [], 'isolation', { perSide: true }],
  ['reverse-nordic', 'Reverse Nordic', 'bodyweight', ['bodyweight'], ['quads'], [], 'isolation'],
  // ---- Lunges
  ['db-walking-lunge', 'Dumbbell Walking Lunge', 'weight', ['dumbbell'], ['quads', 'glutes'], ['hamstrings'], 'lunge', { perSide: true }],
  ['reverse-lunge', 'Dumbbell Reverse Lunge', 'weight', ['dumbbell'], ['quads', 'glutes'], ['hamstrings'], 'lunge', { perSide: true }],
  ['bulgarian-split-squat', 'Bulgarian Split Squat', 'weight', ['dumbbell', 'bench'], ['quads', 'glutes'], [], 'lunge', { perSide: true }],
  ['db-step-up', 'Dumbbell Step Up', 'weight', ['dumbbell', 'bench'], ['quads', 'glutes'], [], 'lunge', { perSide: true }],
  ['smith-split-squat', 'Smith Machine Split Squat', 'weight', ['machine'], ['quads', 'glutes'], [], 'lunge', { perSide: true }],
  // ---- Calves
  ['db-calf-raise', 'Dumbbell Calf Raise', 'weight', ['dumbbell'], ['calves'], [], 'isolation'],
  ['standing-calf-raise', 'Standing Calf Raise Machine', 'weight', ['machine'], ['calves'], [], 'isolation'],
  ['seated-calf-raise', 'Seated Calf Raise', 'weight', ['machine'], ['calves'], [], 'isolation'],
  ['leg-press-calf-raise', 'Leg Press Calf Raise', 'weight', ['machine'], ['calves'], [], 'isolation'],
  ['single-leg-db-calf-raise', 'Single Leg DB Calf Raise', 'weight', ['dumbbell'], ['calves'], [], 'isolation', { perSide: true }],
  // ---- Core
  ['ab-wheel-rollout', 'Ab Roller Wheel Rollout', 'bodyweight', ['other'], ['core'], [], 'core'],
  ['barbell-rollout', 'Barbell Rollout', 'bodyweight', ['barbell'], ['core'], [], 'core'],
  ['cable-crunch', 'Cable Crunch', 'weight', ['cable'], ['core'], [], 'core'],
  ['dead-bug', 'Dead Bug', 'bodyweight', ['bodyweight'], ['core'], [], 'core'],
  ['decline-situp', 'Decline Bench Sit Up', 'bodyweight', ['bench'], ['core'], [], 'core'],
  ['v-up', 'V-Up', 'bodyweight', ['bodyweight'], ['core'], [], 'core'],
  ['hanging-leg-raise', 'Hanging Leg Raise', 'bodyweight', ['pull-up bar'], ['core'], [], 'core'],
  ['captain-chair-knee-raise', "Captain's Chair Knee Raise", 'bodyweight', ['machine'], ['core'], [], 'core'],
  ['lying-leg-raise', 'Lying Leg Raise', 'bodyweight', ['bodyweight'], ['core'], [], 'core'],
  ['hanging-knee-raise', 'Hanging Knee Raise', 'bodyweight', ['pull-up bar'], ['core'], [], 'core'],
  ['reverse-crunch', 'Reverse Crunch', 'bodyweight', ['bench'], ['core'], [], 'core'],
  // ---- Conditioning
  ['goblet-squat-press', 'DB Goblet Squat to Press', 'interval', ['dumbbell'], ['cardio'], ['quads', 'shoulders'], 'conditioning'],
  ['jump-rope', 'Jump Rope', 'interval', ['other'], ['cardio'], ['calves'], 'conditioning'],
  ['cycling', 'Cycling', 'interval', ['cardio machine'], ['cardio'], ['quads'], 'conditioning'],
  ['battle-rope-wave', 'Battle Rope Alternating Wave', 'interval', ['other'], ['cardio'], ['shoulders'], 'conditioning'],
  ['kettlebell-swing', 'Kettlebell Swing', 'interval', ['kettlebell'], ['cardio'], ['glutes', 'hamstrings'], 'conditioning'],
  ['rowing-machine', 'Rowing Machine', 'interval', ['cardio machine'], ['cardio'], ['back'], 'conditioning'],
  ['sled-push', 'Sled Push', 'interval', ['other'], ['cardio'], ['quads'], 'conditioning'],
  ['burpees', 'Burpees', 'interval', ['bodyweight'], ['cardio'], [], 'conditioning'],
  ['assault-bike', 'Assault Bike', 'interval', ['cardio machine'], ['cardio'], [], 'conditioning'],
  ['mountain-climbers', 'Mountain Climbers', 'interval', ['bodyweight'], ['cardio'], ['core'], 'conditioning'],
  ['db-thruster', 'Dumbbell Thruster', 'interval', ['dumbbell'], ['cardio'], ['quads', 'shoulders'], 'conditioning'],
  // ---- Chest
  ['db-incline-bench', 'Dumbbell Incline Bench Press', 'weight', ['dumbbell', 'bench'], ['chest'], ['shoulders', 'triceps'], 'horizontal-push', { main: true }],
  ['incline-barbell-bench', 'Incline Barbell Bench Press', 'weight', ['barbell', 'bench'], ['chest'], ['shoulders', 'triceps'], 'horizontal-push', { main: true }],
  ['machine-incline-press', 'Machine Incline Press', 'weight', ['machine'], ['chest'], ['shoulders', 'triceps'], 'horizontal-push', { main: true }],
  ['incline-smith-press', 'Incline Smith Machine Press', 'weight', ['machine', 'bench'], ['chest'], ['shoulders', 'triceps'], 'horizontal-push', { main: true }],
  ['db-bench-press', 'Dumbbell Bench Press', 'weight', ['dumbbell', 'bench'], ['chest'], ['shoulders', 'triceps'], 'horizontal-push', { main: true }],
  ['barbell-bench-press', 'Barbell Bench Press', 'weight', ['barbell', 'bench'], ['chest'], ['shoulders', 'triceps'], 'horizontal-push', { main: true }],
  ['machine-chest-press', 'Machine Chest Press', 'weight', ['machine'], ['chest'], ['triceps'], 'horizontal-push', { main: true }],
  ['push-up', 'Push Up', 'bodyweight', ['bodyweight'], ['chest'], ['triceps', 'core'], 'horizontal-push'],
  ['db-floor-press', 'Dumbbell Floor Press', 'weight', ['dumbbell'], ['chest'], ['triceps'], 'horizontal-push', { main: true }],
  // ---- Back
  ['barbell-row', 'Barbell Bent Over Row', 'weight', ['barbell'], ['back'], ['biceps'], 'horizontal-pull', { main: true }],
  ['pendlay-row', 'Pendlay Row', 'weight', ['barbell'], ['back'], ['biceps'], 'horizontal-pull', { main: true }],
  ['seated-cable-row', 'Seated Cable Row', 'weight', ['cable'], ['back'], ['biceps'], 'horizontal-pull', { main: true }],
  ['t-bar-row', 'T-Bar Row', 'weight', ['barbell'], ['back'], ['biceps'], 'horizontal-pull', { main: true }],
  ['single-arm-db-row', 'Single Arm Dumbbell Row', 'weight', ['dumbbell', 'bench'], ['back'], ['biceps'], 'horizontal-pull', { main: true, perSide: true }],
  ['chest-supported-db-row', 'Chest Supported Dumbbell Row', 'weight', ['dumbbell', 'bench'], ['back'], ['biceps'], 'horizontal-pull', { main: true }],
  ['seal-row', 'Seal Row', 'weight', ['barbell', 'bench'], ['back'], ['biceps'], 'horizontal-pull', { main: true }],
  ['machine-row', 'Machine Row', 'weight', ['machine'], ['back'], ['biceps'], 'horizontal-pull', { main: true }],
  ['pull-up', 'Pull Up', 'bodyweight', ['pull-up bar'], ['back'], ['biceps'], 'vertical-pull', { main: true }],
  ['chin-up', 'Chin Up', 'bodyweight', ['pull-up bar'], ['back'], ['biceps'], 'vertical-pull', { main: true }],
  ['neutral-grip-pull-up', 'Neutral Grip Pull Up', 'bodyweight', ['pull-up bar'], ['back'], ['biceps'], 'vertical-pull', { main: true }],
  ['lat-pulldown', 'Lat Pulldown', 'weight', ['cable'], ['back'], ['biceps'], 'vertical-pull', { main: true }],
  ['single-arm-pulldown', 'Single Arm Cable Pulldown', 'weight', ['cable'], ['back'], ['biceps'], 'vertical-pull', { perSide: true }],
  // ---- Shoulders
  ['db-shoulder-press', 'Dumbbell Seated Shoulder Press', 'weight', ['dumbbell', 'bench'], ['shoulders'], ['triceps'], 'vertical-push', { main: true }],
  ['db-arnold-press', 'Dumbbell Seated Arnold Press', 'weight', ['dumbbell', 'bench'], ['shoulders'], ['triceps'], 'vertical-push', { main: true }],
  ['barbell-ohp', 'Barbell Overhead Press', 'weight', ['barbell'], ['shoulders'], ['triceps', 'core'], 'vertical-push', { main: true }],
  ['machine-shoulder-press', 'Machine Shoulder Press', 'weight', ['machine'], ['shoulders'], ['triceps'], 'vertical-push', { main: true }],
  ['landmine-press', 'Landmine Press', 'weight', ['barbell'], ['shoulders'], ['chest', 'triceps'], 'vertical-push', { main: true }],
  ['standing-db-press', 'Standing Dumbbell Press', 'weight', ['dumbbell'], ['shoulders'], ['triceps', 'core'], 'vertical-push', { main: true }],
  ['db-lateral-raise', 'Dumbbell Lateral Raise', 'weight', ['dumbbell'], ['shoulders'], [], 'isolation'],
  ['cable-lateral-raise', 'Cable Lateral Raise', 'weight', ['cable'], ['shoulders'], [], 'isolation', { perSide: true }],
  ['machine-lateral-raise', 'Machine Lateral Raise', 'weight', ['machine'], ['shoulders'], [], 'isolation'],
  ['lean-away-lateral-raise', 'Lean-Away Lateral Raise', 'weight', ['dumbbell'], ['shoulders'], [], 'isolation', { perSide: true }],
  ['db-front-raise', 'Dumbbell Front Raise', 'weight', ['dumbbell'], ['shoulders'], [], 'isolation'],
  ['plate-front-raise', 'Plate Front Raise', 'weight', ['other'], ['shoulders'], [], 'isolation'],
  ['cable-front-raise', 'Cable Front Raise', 'weight', ['cable'], ['shoulders'], [], 'isolation'],
  ['barbell-front-raise', 'Barbell Front Raise', 'weight', ['barbell'], ['shoulders'], [], 'isolation'],
  ['face-pull', 'Cable Rope Face Pull', 'weight', ['cable'], ['shoulders', 'back'], [], 'isolation'],
  ['reverse-pec-deck', 'Reverse Pec Deck', 'weight', ['machine'], ['shoulders', 'back'], [], 'isolation'],
  ['db-rear-delt-fly', 'Dumbbell Rear Delt Fly', 'weight', ['dumbbell'], ['shoulders', 'back'], [], 'isolation'],
  ['cable-rear-delt-fly', 'Cable Rear Delt Fly', 'weight', ['cable'], ['shoulders', 'back'], [], 'isolation'],
  ['band-pull-apart', 'Band Pull Apart', 'bodyweight', ['other'], ['shoulders', 'back'], [], 'isolation'],
  // ---- Arms
  ['bench-dip', 'Bench Tricep Dip', 'bodyweight', ['bench'], ['triceps'], ['chest'], 'isolation'],
  ['rope-tricep-extension', 'Cable Rope Tricep Extension', 'weight', ['cable'], ['triceps'], [], 'isolation'],
  ['straight-bar-pushdown', 'Straight Bar Pushdown', 'weight', ['cable'], ['triceps'], [], 'isolation'],
  ['overhead-cable-extension', 'Overhead Cable Tricep Extension', 'weight', ['cable'], ['triceps'], [], 'isolation'],
  ['skull-crusher', 'EZ-Bar Skull Crusher', 'weight', ['barbell', 'bench'], ['triceps'], [], 'isolation'],
  ['close-grip-bench', 'Close Grip Bench Press', 'weight', ['barbell', 'bench'], ['triceps'], ['chest'], 'horizontal-push'],
  ['parallel-bar-dip', 'Parallel Bar Dip', 'bodyweight', ['other'], ['triceps'], ['chest', 'shoulders'], 'vertical-push'],
  ['db-hammer-curl', 'Dumbbell Hammer Curl', 'weight', ['dumbbell'], ['biceps'], [], 'isolation'],
  ['db-bicep-curl', 'Dumbbell Bicep Curl', 'weight', ['dumbbell'], ['biceps'], [], 'isolation'],
  ['rope-hammer-curl', 'Cable Rope Hammer Curl', 'weight', ['cable'], ['biceps'], [], 'isolation'],
  ['ez-bar-curl', 'EZ-Bar Curl', 'weight', ['barbell'], ['biceps'], [], 'isolation'],
  ['incline-db-curl', 'Incline Dumbbell Curl', 'weight', ['dumbbell', 'bench'], ['biceps'], [], 'isolation'],
  ['cable-curl', 'Cable Curl', 'weight', ['cable'], ['biceps'], [], 'isolation'],
  ['preacher-curl', 'Preacher Curl', 'weight', ['machine'], ['biceps'], [], 'isolation'],
  // ---- Hinge / posterior chain
  ['barbell-deadlift', 'Barbell Deadlift', 'weight', ['barbell'], ['hamstrings', 'glutes', 'back'], ['core'], 'hinge', { main: true, bigLift: true }],
  ['trap-bar-deadlift', 'Trap Bar Deadlift', 'weight', ['barbell'], ['glutes', 'quads', 'back'], ['hamstrings'], 'hinge', { main: true, bigLift: true }],
  ['romanian-deadlift', 'Romanian Deadlift', 'weight', ['barbell'], ['hamstrings', 'glutes'], ['back'], 'hinge', { main: true, bigLift: true }],
  ['sumo-deadlift', 'Sumo Deadlift', 'weight', ['barbell'], ['glutes', 'hamstrings'], ['quads', 'back'], 'hinge', { main: true, bigLift: true }],
  ['rack-pull', 'Rack Pull', 'weight', ['barbell'], ['back', 'glutes'], ['hamstrings'], 'hinge', { main: true, bigLift: true }],
  ['barbell-hip-thrust', 'Barbell Hip Thrust', 'weight', ['barbell', 'bench'], ['glutes'], ['hamstrings'], 'hinge', { main: true, bigLift: true }],
  ['barbell-glute-bridge', 'Barbell Glute Bridge', 'weight', ['barbell'], ['glutes'], ['hamstrings'], 'hinge', { bigLift: true }],
  ['smith-hip-thrust', 'Smith Machine Hip Thrust', 'weight', ['machine', 'bench'], ['glutes'], ['hamstrings'], 'hinge', { main: true, bigLift: true }],
  ['hip-thrust-machine', 'Hip Thrust Machine', 'weight', ['machine'], ['glutes'], ['hamstrings'], 'hinge', { main: true, bigLift: true }],
  ['cable-pull-through', 'Cable Pull Through', 'weight', ['cable'], ['glutes', 'hamstrings'], [], 'hinge'],
  ['single-leg-hip-thrust', 'Single Leg Hip Thrust', 'bodyweight', ['bench'], ['glutes'], ['hamstrings'], 'hinge', { perSide: true }],
  ['lying-ham-curl', 'Lying Hamstring Curl', 'weight', ['machine'], ['hamstrings'], [], 'isolation'],
  ['seated-ham-curl', 'Seated Hamstring Curl', 'weight', ['machine'], ['hamstrings'], [], 'isolation'],
  ['single-leg-ham-curl', 'Single Leg Hamstring Curl', 'weight', ['machine'], ['hamstrings'], [], 'isolation', { perSide: true }],
  ['nordic-curl', 'Nordic Hamstring Curl', 'bodyweight', ['bodyweight'], ['hamstrings'], [], 'isolation'],
  ['stability-ball-curl', 'Stability Ball Leg Curl', 'bodyweight', ['other'], ['hamstrings'], ['glutes'], 'isolation']
];

/** Groups of exercises that can stand in for each other. */
const FAMILIES: string[][] = [
  ['barbell-back-squat', 'front-squat', 'hack-squat', 'smith-squat', 'safety-bar-squat'],
  ['seated-leg-press', 'hack-squat', 'goblet-squat', 'single-leg-press', 'smith-squat'],
  ['db-walking-lunge', 'reverse-lunge', 'bulgarian-split-squat', 'db-step-up', 'smith-split-squat'],
  ['leg-extension', 'heel-elevated-goblet-squat', 'reverse-nordic', 'single-leg-extension'],
  ['db-calf-raise', 'standing-calf-raise', 'seated-calf-raise', 'leg-press-calf-raise', 'single-leg-db-calf-raise'],
  ['ab-wheel-rollout', 'cable-crunch', 'dead-bug', 'v-up', 'barbell-rollout'],
  ['decline-situp', 'cable-crunch', 'v-up', 'dead-bug', 'reverse-crunch'],
  ['hanging-leg-raise', 'captain-chair-knee-raise', 'lying-leg-raise', 'hanging-knee-raise', 'reverse-crunch'],
  [
    'goblet-squat-press',
    'jump-rope',
    'cycling',
    'battle-rope-wave',
    'kettlebell-swing',
    'rowing-machine',
    'sled-push',
    'burpees',
    'assault-bike',
    'mountain-climbers',
    'db-thruster'
  ],
  ['db-incline-bench', 'incline-barbell-bench', 'machine-incline-press', 'incline-smith-press'],
  ['db-bench-press', 'barbell-bench-press', 'machine-chest-press', 'push-up', 'db-floor-press'],
  ['barbell-row', 'pendlay-row', 'seated-cable-row', 't-bar-row', 'single-arm-db-row'],
  ['chest-supported-db-row', 'seal-row', 'machine-row', 'seated-cable-row', 'single-arm-db-row'],
  ['db-shoulder-press', 'db-arnold-press', 'barbell-ohp', 'machine-shoulder-press', 'landmine-press', 'standing-db-press'],
  ['bench-dip', 'rope-tricep-extension', 'straight-bar-pushdown', 'overhead-cable-extension', 'skull-crusher', 'close-grip-bench', 'parallel-bar-dip'],
  ['face-pull', 'reverse-pec-deck', 'db-rear-delt-fly', 'cable-rear-delt-fly', 'band-pull-apart'],
  ['db-hammer-curl', 'db-bicep-curl', 'rope-hammer-curl', 'ez-bar-curl', 'incline-db-curl', 'cable-curl', 'preacher-curl'],
  ['barbell-deadlift', 'trap-bar-deadlift', 'romanian-deadlift', 'sumo-deadlift', 'rack-pull'],
  ['barbell-hip-thrust', 'barbell-glute-bridge', 'smith-hip-thrust', 'cable-pull-through', 'hip-thrust-machine', 'single-leg-hip-thrust'],
  ['lying-ham-curl', 'seated-ham-curl', 'nordic-curl', 'stability-ball-curl', 'single-leg-ham-curl', 'romanian-deadlift'],
  ['pull-up', 'lat-pulldown', 'chin-up', 'neutral-grip-pull-up', 'single-arm-pulldown'],
  ['db-lateral-raise', 'cable-lateral-raise', 'machine-lateral-raise', 'lean-away-lateral-raise'],
  ['db-front-raise', 'plate-front-raise', 'cable-front-raise', 'barbell-front-raise']
];

export function buildLibrary(): Exercise[] {
  const alts = new Map<string, string[]>();
  for (const fam of FAMILIES) {
    for (const id of fam) {
      const list = alts.get(id) ?? [];
      for (const other of fam) if (other !== id && !list.includes(other)) list.push(other);
      alts.set(id, list);
    }
  }
  return DEFS.map(([id, name, type, equipment, primary, secondary, pattern, flags]) => ({
    id,
    name,
    type,
    equipment,
    primary,
    secondary,
    pattern,
    main: flags?.main,
    bigLift: flags?.bigLift,
    perSide: flags?.perSide,
    alternatives: alts.get(id) ?? []
  }));
}

/** Exercises and movement patterns that load each body area. */
export const PAIN_MAP: Record<BodyArea, { patterns: Pattern[]; ids: string[] }> = {
  knee: {
    patterns: ['squat', 'lunge'],
    ids: ['leg-extension', 'single-leg-extension', 'reverse-nordic', 'jump-rope', 'burpees', 'db-thruster', 'goblet-squat-press', 'sled-push']
  },
  'lower back': {
    patterns: ['hinge'],
    ids: ['barbell-row', 'pendlay-row', 't-bar-row', 'barbell-back-squat', 'front-squat', 'ab-wheel-rollout', 'barbell-rollout', 'decline-situp', 'v-up', 'kettlebell-swing', 'standing-db-press', 'barbell-ohp']
  },
  shoulder: {
    patterns: ['vertical-push'],
    ids: ['bench-dip', 'parallel-bar-dip', 'db-incline-bench', 'incline-barbell-bench', 'barbell-bench-press', 'db-lateral-raise', 'db-front-raise', 'barbell-front-raise', 'plate-front-raise', 'pull-up', 'chin-up', 'battle-rope-wave', 'db-thruster', 'goblet-squat-press']
  },
  elbow: {
    patterns: [],
    ids: ['skull-crusher', 'bench-dip', 'parallel-bar-dip', 'rope-tricep-extension', 'overhead-cable-extension', 'straight-bar-pushdown', 'close-grip-bench', 'ez-bar-curl', 'db-bicep-curl', 'preacher-curl', 'chin-up']
  },
  wrist: {
    patterns: [],
    ids: ['push-up', 'barbell-bench-press', 'front-squat', 'ab-wheel-rollout', 'barbell-rollout', 'burpees', 'mountain-climbers', 'ez-bar-curl', 'db-floor-press', 'bench-dip']
  },
  hip: {
    patterns: [],
    ids: ['barbell-hip-thrust', 'sumo-deadlift', 'bulgarian-split-squat', 'db-walking-lunge', 'reverse-lunge', 'hanging-leg-raise', 'lying-leg-raise', 'cycling', 'assault-bike']
  },
  neck: { patterns: [], ids: ['barbell-back-squat', 'barbell-ohp', 'decline-situp', 'v-up'] },
  ankle: {
    patterns: [],
    ids: ['jump-rope', 'burpees', 'db-calf-raise', 'single-leg-db-calf-raise', 'standing-calf-raise', 'db-step-up', 'sled-push', 'db-walking-lunge']
  }
};

export function affectsArea(ex: Exercise, area: BodyArea): boolean {
  const m = PAIN_MAP[area];
  return m.patterns.includes(ex.pattern) || m.ids.includes(ex.id);
}
