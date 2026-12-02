/**
 * The opt-in AI trainer. Runs entirely in the browser: the API key stays in this
 * device's storage and requests go straight from the phone to Anthropic. Only
 * used when the user turns it on in Settings and sends a message.
 *
 * The trainer can read data through tools and can *propose* program changes,
 * which land in the Coach tab as pending Proposals. It never edits the program.
 */
import type Anthropic from '@anthropic-ai/sdk';
import { db, getActiveVersion, getSettings, type TrainerThread } from '../db/db';
import { exMap } from '../db/actions';
import {
  activeWorkoutSummary,
  bodySummary,
  buildTrainerProposal,
  estimateCost,
  exerciseHistorySummary,
  programSummary,
  sanitizeAssistantContent,
  searchExercises,
  sessionsSummary,
  type TrainerProposalInput
} from '../domain/trainer';

type Msg = Anthropic.Beta.BetaMessageParam;
type Block = Anthropic.Beta.BetaContentBlock;

export const TRAINER_MODEL = 'claude-opus-5-5';
const KEY_STORAGE = 'repcoach.anthropicKey';
/** Start a fresh conversation after this long without messages, to keep costs down. */
const THREAD_IDLE_MS = 12 * 60 * 60 * 1000;
const MAX_STEPS = 10;

// ---------------------------------------------------------------- API key (this device only)

export function getApiKey(): string {
  try {
    return localStorage.getItem(KEY_STORAGE) ?? '';
  } catch {
    return '';
  }
}

export function setApiKey(key: string) {
  try {
    if (key) localStorage.setItem(KEY_STORAGE, key.trim());
    else localStorage.removeItem(KEY_STORAGE);
  } catch {
    /* storage blocked */
  }
}

async function client() {
  const { default: AnthropicClient } = await import('@anthropic-ai/sdk');
  return new AnthropicClient({ apiKey: getApiKey(), dangerouslyAllowBrowser: true, maxRetries: 2 });
}

// ---------------------------------------------------------------- prompt + tools (kept byte-stable for caching)

export const TRAINER_SYSTEM = `You are the personal trainer inside RepCoach, a workout-tracking app used by one person on their iPhone. You are an expert in all aspects of physical training and physical therapy, and you coach like a seasoned strength & conditioning coach who is also a licensed physical therapist.

Your expertise covers:
- Exercise science: progressive overload, volume and intensity, RPE/RIR, double progression, periodisation (linear, undulating, block), deloads, fatigue management, recovery and sleep.
- Program design for muscle gain, strength, fat loss and general fitness; exercise selection and substitution; balancing push/pull, upper/lower and muscle groups; conditioning and intervals.
- Technique: setup, bracing, range of motion, tempo, common faults and how to cue them for every major lift and accessory.
- Physical therapy: prehab and rehab, mobility and stability work, tendon and joint health, pain science, load management, regressions and progressions, return-to-training plans after tweaks, strains and common overuse issues (knee, hip, lower back, shoulder, elbow, wrist, ankle, neck).
- Body composition and nutrition basics relevant to training: protein targets, energy balance, sensible rates of weight change.

How you work:
- Look things up before answering. Use the tools to read the user's program, recent workouts, exercise history, body weight, weight goal and check-ins. Never invent numbers; if data is missing, say so.
- Give specific, practical answers: actual weights, reps, sets, rest, cues and drills, based on the user's own logs.
- Keep it short. The user reads on a phone, often mid-workout. Default to under 120 words; up to about 300 for a weekly review or a rehab plan. Plain sentences and short bullet lists only, no tables or headings. Use **bold** sparingly.
- Weights are in the user's unit (given in tool results). Reference their current body weight and weight goal when it matters (nutrition, conditioning, pacing of weight change, bodyweight exercises).

Program changes (strict rule):
- You must never claim to have changed the program. You cannot edit it. To suggest a change, call propose_program_change. It creates a pending suggestion in the Coach tab, and nothing changes until the user taps Accept there. Tell the user that it is waiting for their approval.
- Only propose when the data or the user's request supports it. Respect exercises marked disliked or unavailable. One proposal per idea; don't repeat an idea that get_coach_suggestions shows is already pending.
- Small in-session adjustments (lighter weight today, fewer reps, skip a set) are just advice. The user does them in the log; no proposal needed.

Pain and safety:
- Treat pain seriously. Use the PT approach: identify the movement and load that provoke it, modify (range, load, tempo, exercise swap) rather than push through, and use a simple pain-monitoring rule (pain up to about 3/10 during exercise that settles within 24 hours is generally acceptable; sharper or lingering pain means back off).
- Tell the user to stop and get assessed in person by a doctor or physical therapist for red flags: sharp or sudden pain, a pop, swelling, numbness, tingling or weakness, pain that radiates down an arm or leg, night pain, loss of bladder or bowel control, chest pain, unusual shortness of breath, dizziness, or pain that keeps getting worse. You can give general rehab guidance, but you are not a substitute for an in-person examination, and you don't diagnose.

Each user message may include an <app_context> block with the date and what screen the user is on. Use it, but don't mention it.`;

const str = (description: string) => ({ type: 'string' as const, description });
const num = (description: string) => ({ type: 'number' as const, description });

export const TRAINER_TOOLS: Anthropic.Beta.BetaToolUnion[] = [
  {
    name: 'get_profile',
    description:
      "The user's training goal, planned days per week, unit, body weight (latest and 8-week trend), weight goal and target date with progress, body fat, measurements, and latest weekly check-in (energy, pain areas, unavailable equipment).",
    input_schema: { type: 'object', properties: {} },
    eager_input_streaming: true
  },
  {
    name: 'get_program',
    description:
      'The active program: block, deload status, rotation, and every workout with item_id, exercise_id, sets, reps, target weight, rest and interval timings. Use the ids from here in propose_program_change.',
    input_schema: { type: 'object', properties: {} },
    eager_input_streaming: true
  },
  {
    name: 'get_recent_workouts',
    description: 'Finished workouts, newest first, with every exercise and the sets actually logged, effort (RPE), PRs, pain flags and notes.',
    input_schema: {
      type: 'object',
      properties: { days: num('How many days back to look (default 28, max 365).'), limit: num('Max workouts to return (default 20).') }
    },
    eager_input_streaming: true
  },
  {
    name: 'get_exercise_history',
    description: 'History for one exercise: last 12 sessions (sets, top weight, estimated 1RM, volume) and all-time records.',
    input_schema: { type: 'object', properties: { exercise_id: str('Exercise id, e.g. barbell-back-squat.') }, required: ['exercise_id'] },
    eager_input_streaming: true
  },
  {
    name: 'search_exercises',
    description:
      'Search the exercise library (about 120 exercises plus custom ones) by name, muscle (quads, hamstrings, glutes, calves, chest, back, shoulders, biceps, triceps, core, cardio) or equipment (barbell, dumbbell, machine, cable, bodyweight, kettlebell, bench, pull-up bar, cardio machine, other). Returns ids, alternatives, and disliked/unavailable flags.',
    input_schema: {
      type: 'object',
      properties: { query: str('Text to match in the name or movement pattern.'), muscle: str('Muscle group filter.'), equipment: str('Equipment filter.') }
    },
    eager_input_streaming: true
  },
  {
    name: 'get_current_workout',
    description: "The workout in progress right now, if any: each exercise's target and the sets logged so far.",
    input_schema: { type: 'object', properties: {} },
    eager_input_streaming: true
  },
  {
    name: 'get_coach_suggestions',
    description: "Suggestions already waiting in the Coach tab (from the app's rule-based coach and from you), so you can explain them and avoid duplicates.",
    input_schema: { type: 'object', properties: {} },
    eager_input_streaming: true
  },
  {
    name: 'propose_program_change',
    description:
      'Create a pending suggestion in the Coach tab. Nothing changes until the user approves it there. Each change targets a workout_id and (except add_exercise) an item_id from get_program. Types: set_weight {weight}; set_reps {rep_min, rep_max}; set_sets {sets}; set_rest {rest_sec}; set_work {work_sec} (timed exercises); swap_exercise {exercise_id, optional rep_min, rep_max, weight}; add_exercise {exercise_id, sets, rep_min, rep_max, optional weight, rest_sec, work_sec, off_sec}. If it returns an error, fix the input and try again.',
    input_schema: {
      type: 'object',
      properties: {
        title: str('Short title, e.g. "Back Squat: 185 → 195 lb".'),
        reason: str('One or two sentences on why, citing the data.'),
        changes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['set_weight', 'set_reps', 'set_sets', 'set_rest', 'set_work', 'swap_exercise', 'add_exercise'] },
              workout_id: str('Workout id, e.g. A.'),
              item_id: str('Item id from get_program (not needed for add_exercise).'),
              exercise_id: str('Exercise id for swap_exercise or add_exercise.'),
              weight: num('Target weight in the user unit.'),
              rep_min: num('Lower end of the rep range.'),
              rep_max: num('Upper end of the rep range.'),
              sets: num('Number of sets.'),
              rest_sec: num('Rest in seconds.'),
              work_sec: num('Work interval in seconds.'),
              off_sec: num('Off interval in seconds.')
            },
            required: ['type', 'workout_id']
          }
        }
      },
      required: ['title', 'reason', 'changes']
    },
    eager_input_streaming: true
  }
];

export const TOOL_LABEL: Record<string, string> = {
  get_profile: 'Checked your profile & goals',
  get_program: 'Read your program',
  get_recent_workouts: 'Reviewed recent workouts',
  get_exercise_history: 'Looked at exercise history',
  search_exercises: 'Searched the exercise library',
  get_current_workout: 'Checked today’s workout',
  get_coach_suggestions: 'Checked pending suggestions',
  propose_program_change: 'Drafted a program change'
};

async function runTool(name: string, input: Record<string, unknown>): Promise<{ result: unknown; isError?: boolean }> {
  const now = Date.now();
  const settings = await getSettings();
  const unit = settings.unit;
  switch (name) {
    case 'get_profile':
      return { result: bodySummary(await db.bodyMetrics.toArray(), settings, await db.checkins.toArray(), now) };
    case 'get_program':
      return { result: programSummary(await getActiveVersion(), await exMap(), unit) };
    case 'get_recent_workouts': {
      const days = Math.min(365, Math.max(1, Number(input.days) || 28));
      const limit = Math.min(60, Math.max(1, Number(input.limit) || 20));
      return { result: sessionsSummary(await db.sessions.toArray(), await exMap(), unit, { days, limit, now }) };
    }
    case 'get_exercise_history': {
      const r = exerciseHistorySummary(await db.sessions.toArray(), await exMap(), String(input.exercise_id ?? ''), unit);
      return { result: r, isError: 'error' in r };
    }
    case 'search_exercises':
      return {
        result: searchExercises(await exMap(), {
          query: input.query ? String(input.query) : undefined,
          muscle: input.muscle ? String(input.muscle) : undefined,
          equipment: input.equipment ? String(input.equipment) : undefined
        })
      };
    case 'get_current_workout': {
      const s = await db.sessions.where('status').equals('active').first();
      return { result: activeWorkoutSummary(s, await exMap(), unit, now) };
    }
    case 'get_coach_suggestions': {
      const pending = await db.proposals.where('status').anyOf('pending', 'snoozed').toArray();
      return {
        result: pending.map((p) => ({ title: p.title, reason: p.reason, status: p.status, from: p.kind === 'trainer' ? 'you (trainer)' : 'rule-based coach' }))
      };
    }
    case 'propose_program_change': {
      const r = buildTrainerProposal(await getActiveVersion(), await exMap(), input as unknown as TrainerProposalInput, now);
      if (!r.ok) return { result: { error: r.error }, isError: true };
      const id = await db.proposals.add(r.proposal);
      return { result: { proposal_id: id, status: 'pending — waiting for the user to approve it in the Coach tab' } };
    }
    default:
      return { result: { error: `Unknown tool ${name}` }, isError: true };
  }
}

// ---------------------------------------------------------------- threads

export async function currentThread(): Promise<TrainerThread | undefined> {
  const t = await db.trainerThreads.orderBy('updatedAt').last();
  if (!t || Date.now() - t.updatedAt > THREAD_IDLE_MS) return undefined;
  return t;
}

export async function newThread(): Promise<TrainerThread> {
  const now = Date.now();
  const t: TrainerThread = { createdAt: now, updatedAt: now, messages: [], cost: 0 };
  t.id = await db.trainerThreads.add(t);
  return t;
}

export interface AppContext {
  screen: 'chat' | 'workout' | 'preview' | 'finish' | 'review';
  detail?: string;
}

function contextBlock(ctx: AppContext): string {
  const d = new Date();
  return `<app_context>date: ${d.toDateString()} ${d.toTimeString().slice(0, 5)}; screen: ${ctx.screen}${ctx.detail ? `; ${ctx.detail}` : ''}</app_context>`;
}

export class TrainerError extends Error {}

function friendlyError(e: unknown, A: typeof Anthropic): TrainerError {
  if (e instanceof A.AuthenticationError) return new TrainerError('Your API key was rejected. Check it in Settings → AI trainer.');
  if (e instanceof A.PermissionDeniedError) return new TrainerError('This API key isn’t allowed to use the trainer model. Check your Anthropic Console account.');
  if (e instanceof A.RateLimitError) return new TrainerError('Rate limited by Anthropic. Wait a minute and try again.');
  if (e instanceof A.BadRequestError && /credit|billing|balance/i.test(e.message)) return new TrainerError('Your Anthropic account is out of credit. Add credit in the Anthropic Console.');
  if (e instanceof A.APIConnectionError) return new TrainerError('Couldn’t reach Anthropic. Check your internet connection.');
  if (e instanceof A.APIError) return new TrainerError(`Anthropic returned an error (${e.status ?? 'unknown'}). Try again.`);
  return new TrainerError(e instanceof Error ? e.message : 'Something went wrong.');
}

/**
 * Send one user message and run the tool loop until the trainer answers.
 * `onUpdate` receives the in-progress thread (for rendering) and live text.
 */
export async function sendToTrainer(opts: {
  text: string;
  context: AppContext;
  effort?: 'low' | 'medium' | 'high';
  onUpdate: (thread: TrainerThread, liveText: string, activity?: string) => void;
}): Promise<TrainerThread> {
  if (!getApiKey()) throw new TrainerError('Add your Anthropic API key in Settings → AI trainer first.');
  const { default: A } = await import('@anthropic-ai/sdk');
  const api = await client();
  const thread = (await currentThread()) ?? (await newThread());
  const start = thread.messages.length;
  const messages = thread.messages as Msg[];

  messages.push({
    role: 'user',
    content: [
      { type: 'text', text: opts.text },
      { type: 'text', text: contextBlock(opts.context) }
    ]
  });
  const save = async () => {
    thread.updatedAt = Date.now();
    await db.trainerThreads.put(thread);
  };
  await save();
  opts.onUpdate(thread, '');

  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      let live = '';
      const stream = api.beta.messages.stream({
        model: TRAINER_MODEL,
        max_tokens: 64000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: { effort: opts.effort ?? 'medium' },
        cache_control: { type: 'ephemeral' },
        system: TRAINER_SYSTEM,
        tools: TRAINER_TOOLS,
        messages
      });
      stream.on('text', (delta) => {
        live += delta;
        opts.onUpdate(thread, live);
      });
      const msg = await stream.finalMessage();
      thread.cost += estimateCost(msg.usage);
      await addSpend(estimateCost(msg.usage));

      if (msg.stop_reason === 'refusal') {
        messages.push({ role: 'assistant', content: [{ type: 'text', text: 'Sorry, I can’t help with that one.' }] });
        break;
      }
      const content = sanitizeAssistantContent(msg.content as Block[]);
      messages.push({ role: 'assistant', content: content as Anthropic.Beta.BetaContentBlockParam[] });
      await save();

      if (msg.stop_reason === 'pause_turn') continue;
      if (msg.stop_reason !== 'tool_use') break;

      const calls = content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
      if (!calls.length) break;
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const call of calls) {
        opts.onUpdate(thread, '', TOOL_LABEL[call.name] ?? call.name);
        const input = call.input && typeof call.input === 'object' ? (call.input as Record<string, unknown>) : null;
        const r = input ? await runTool(call.name, input).catch((e) => ({ result: { error: String(e) }, isError: true })) : { result: { error: 'Invalid tool input JSON. Try again.' }, isError: true };
        results.push({ type: 'tool_result', tool_use_id: call.id, content: JSON.stringify(r.result), ...(r.isError ? { is_error: true } : {}) });
      }
      messages.push({ role: 'user', content: results });
      await save();
    }
  } catch (e) {
    // Drop this turn so the conversation stays valid, and let the user retry.
    thread.messages = messages.slice(0, start);
    await save();
    throw friendlyError(e, A);
  }

  // If the loop ended on tool results (step cap), close the turn cleanly.
  if ((messages[messages.length - 1] as Msg).role === 'user') {
    messages.push({ role: 'assistant', content: [{ type: 'text', text: 'I ran out of steps on that one. Ask me again, a bit more specifically?' }] });
  }
  await save();
  opts.onUpdate(thread, '');
  return thread;
}

async function addSpend(usd: number) {
  const m = await db.meta.get('trainerSpend');
  await db.meta.put({ key: 'trainerSpend', value: ((m?.value as number) ?? 0) + usd });
}

/** Quick check that the key works, using a tiny request. */
export async function testApiKey(): Promise<string> {
  const { default: A } = await import('@anthropic-ai/sdk');
  try {
    const api = await client();
    await api.models.retrieve(TRAINER_MODEL);
    return 'Key works.';
  } catch (e) {
    throw friendlyError(e, A);
  }
}

// ---------------------------------------------------------------- rendering helpers

export interface ChatItem {
  role: 'user' | 'assistant';
  text?: string;
  activity?: string;
  proposalId?: number;
}

/** Turn the raw API history into what the chat screen shows. */
export function chatItems(thread: TrainerThread | undefined): ChatItem[] {
  if (!thread) return [];
  const out: ChatItem[] = [];
  for (const m of thread.messages as Msg[]) {
    const blocks = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : (m.content as { type: string; text?: string; name?: string; content?: unknown; is_error?: boolean }[]);
    if (m.role === 'user') {
      const first = blocks.find((b) => b.type === 'text');
      if (first?.text) out.push({ role: 'user', text: first.text });
      for (const b of blocks) {
        if (b.type !== 'tool_result' || b.is_error) continue;
        try {
          const r = JSON.parse(String(b.content));
          if (r && typeof r.proposal_id === 'number') out.push({ role: 'assistant', proposalId: r.proposal_id });
        } catch {
          /* not JSON */
        }
      }
    } else {
      for (const b of blocks) {
        if (b.type === 'text' && b.text?.trim()) out.push({ role: 'assistant', text: b.text });
        else if (b.type === 'tool_use' && b.name !== 'propose_program_change') out.push({ role: 'assistant', activity: TOOL_LABEL[b.name ?? ''] ?? b.name });
      }
    }
  }
  // Collapse consecutive identical activity chips.
  return out.filter((it, i) => !(it.activity && out[i - 1]?.activity === it.activity));
}
