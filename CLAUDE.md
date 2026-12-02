# RepCoach: notes for Claude

A personal workout tracker that replaces the user's Trainerize app. It is for one person only: no accounts, no backend, no social features. It runs as a PWA installed to the iPhone home screen, and all data stays on the device (the only exception is the opt-in AI trainer, below).

## Status
- v1.1.0: `npm test` passes all 42 tests (34 coach + 8 trainer), `npm run build` is clean, and the UI was checked in a browser at 390×844.
- Deployed: pushing to `main` runs `.github/workflows/deploy.yml` (test, build, deploy to GitHub Pages, source = GitHub Actions). The user installs it from Safari → Share → Add to Home Screen.
- v1.1 added the opt-in AI trainer and exercise examples (muscle diagram + demo video link). The trainer has not been tried against the live API from the app yet; it needs the user's own key.
- It has not been tested on a real iPhone yet. Things to check there: WebAudio beeps (muted by the silent switch), Screen Wake Lock, file export via `<a download>`, and the photo picker.

## Decisions the user made (don't relitigate)
- Platform is a PWA, not native. **Apple Health sync is explicitly not needed.**
- The coach must **never change the program without explicit approval**. Every change is a Proposal the user can Accept, Edit, Snooze (1 week) or Reject.
- Rejected proposals aren't suggested again within `rejectCooldownDays` (default 28) unless the data changes by 10% or more. Rejecting with reason "dislike" or "equipment" marks the suggested exercise as disliked or unavailable, and it is never suggested again.
- The rule-based coach runs on the device and is always on.
- **AI trainer (opt-in, off by default).** The user chose an AI trainer using their own Anthropic API key (stored only in this device's `localStorage`, never in backups). Data goes to Anthropic only when the user sends the trainer a message. It runs on `claude-opus-5-5`, called straight from the browser (`dangerouslyAllowBrowser`). It must be expert in training *and* physical therapy, with red flags that send the user to an in-person clinician.
- The trainer can only **propose** program changes (`propose_program_change` creates a pending `kind: 'trainer'` Proposal in the Coach tab). It never edits the program.
- Exercise examples are a muscle diagram plus a "Watch a demo" YouTube search link. The user did not want written form guides (the trainer can give form cues on request).
- The trainer can see the user's current body weight and weight goal (`Settings.goalWeight`/`goalDate`, set in More → Body).

## The user's program (seeded as Block 1, rotation A→B→C→D, 60s rest unless noted)
- **A, Legs & Core:** Back Squat 3×12–15; DB Walking Lunge 3×12–15/leg; Seated Leg Press 3×12; Leg Extension 3×12–15/leg; DB Calf Raise 3×20; Ab Wheel 3×12–15; DB Goblet Squat to Press 4×30s on/30s off
- **B, Upper 1:** DB Incline Bench 3×12–15; Barbell Row 3×12–15; DB Seated Shoulder Press 3×12–15; Bench Dip 3×15–20; Cable Face Pull 3×15; DB Hammer Curl 3×12–15; Jump Rope 4×30/30
- **C, Posterior & Core:** Deadlift 3×12–15; DB Step Up 3×20/leg; Hip Thrust 3×12–15; Lying Ham Curl 3×20; Decline Sit Up 3×15–20; Hanging Leg Raise 3×15; Cycling 4×30/30
- **D, Upper 2:** DB Bench 3×12–15; Pull Up 3×failure; DB Arnold Press 3×12–15; Chest-Supported DB Row 3×12–15; DB Curl 3×12–15; Rope Tricep Ext 3×15; Superset ×3 (DB Lateral Raise 15 + DB Front Raise 15, 60s rest after the pair); Battle Rope 3×30/30

## Architecture
- Stack: React 18 + TypeScript + Vite 6, Dexie 4 (IndexedDB) with dexie-react-hooks, vite-plugin-pwa (Workbox), vitest. Charts are hand-written SVG (`src/ui/components/LineChart.tsx`). There's no router library: it's a tiny hash router (`src/ui/router.ts`), and `base: './'` lets it run from any subpath.
- `src/domain/` is **pure logic with no DOM or DB access**. Keep it that way so it stays testable.
  - `types.ts`: data model (Exercise, ProgramVersion, WorkoutTemplate, TemplateItem, Session, SessionEntry, SetLog, Proposal, Change, CheckIn, Settings, BodyMetric, ProgressPhoto).
  - `coach.ts`: `runCoach(input)` returns `{create, supersede, wake}`. The rules are progression (double progression: +small/+big increment after hitting the top of the range in N sessions; reps then load for bodyweight; +5s work for intervals), struggle (average reps < repMin−1), plateau (no e1RM or volume gain in N sessions; options are swap, rep-range change or +1 set), pain/skip/equipment swaps (falling back to "ease off" when every alternative loads the painful area), deload (RPE ≥ 9 average, energy ≤ 2, performance drop on 3+ lifts, or the calendar, but the calendar trigger is skipped when a block is due), end deload after 7 days, block rotation (`buildBlock`: main lifts follow the goal's phase rep scheme with weight from e1RM, about ⅓ of accessories swap, finishers rotate), muscle balance (a group below ⅓ of the median weekly sets), and schedule (condense 4→3 days via `condenseWorkouts`, or restore). `staleProposals` supersedes proposals whose items changed.
  - `program.ts`: `applyChanges` (immutable, returns a new version), `rollbackTo`, `nextWorkoutId`, `diffWorkouts`, and the labels.
  - `calc.ts`: e1RM (Epley), volume, records and PR detection, streaks.
  - `library.ts`: about 120 exercises plus FAMILIES (mutual alternatives) and PAIN_MAP.
  - `seed.ts`: the program above plus DEFAULT_SETTINGS. `fakeHistory.ts`: a deterministic 12-week generator for the dev preview.
- `src/domain/trainer.ts` (pure): the trainer's data lookups (`programSummary`, `sessionsSummary`, `exerciseHistorySummary`, `bodySummary`, `searchExercises`, `activeWorkoutSummary`), `buildTrainerProposal` (validates and converts the trainer's changes into a Proposal), `sanitizeAssistantContent` (fallback-block echo rule), `estimateCost`, `demoVideoUrl`. Tests in `src/domain/trainer.test.ts`.
- `src/ai/trainer.ts`: system prompt, tools, the manual tool loop (`sendToTrainer`, streaming via `client.beta.messages.stream` with server-side `fallbacks: 'default'`), threads and the API key. The SDK (`@anthropic-ai/sdk`, pinned exact) is lazy-loaded. The system prompt and tool list must stay byte-stable within a thread; per-turn context goes in the user message as `<app_context>`. Threads (`trainerThreads` table, Dexie v2) keep the raw API history unchanged (never strip or edit earlier thinking blocks); a new thread starts after 12 h idle or on "New chat".
- `src/db/db.ts` holds the Dexie schema and `ensureSeeded`. The active version is `meta.activeVersion`, and every change adds a new version (`saveNewVersion`).
- `src/db/actions.ts` holds the coach actions (`runCoachNow`, `acceptProposal`, `rejectProposal`, `snoozeProposal`, `saveCheckIn`), sessions (`startSession`, `makeEntry`, `finishSession`, which computes PRs and runs the coach when `coachTiming === 'afterWorkout'`), backup (JSON with photos as data URLs, plus CSV), and the dev tools.
- `src/ui/screens/Trainer.tsx`: `TrainerChat` (page and full-screen overlay; the workout uses the overlay so its rest timer keeps running) and the `#/trainer[/review|/briefing/<id>|/recap/<sessionId>]` route. `src/ui/components/ExerciseInfo.tsx`: `MuscleMap` SVG + demo link, shown from the workout (tap an exercise name), Library and Progress.
- `src/ui/screens/` contains Today, Preview, Workout (live logging, rest timer, supersets, PR toast, wake lock), Finish, History/SessionDetail, Coach (proposal cards with options, per-change checkboxes for blocks, edit, side-by-side compare, reject reasons), CheckIn, ProgramHistory (rollback), Progress/ExerciseDetail, Body, Program/WorkoutEditor, Library, Settings and More.
- Hidden dev options: Settings → tap "RepCoach" 5× to get "Generate 12 weeks of fake history" and "Reset all data".

## Conventions
- Run `npm test` and `npm run build` before you finish any change. Add tests in `src/domain/domain.test.ts` for any new coach rule.
- Design is mobile-first for a 390px width, with tap targets of at least 44px. Dark mode is the default. CSS variables live in `src/ui/styles.css`.
- Never write personal details into code or commits.
