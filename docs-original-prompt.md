Build me a personal workout-tracking app for my iPhone. It replaces the Trainerize app I use now, so it must track the same metrics. It's only for me: no trainer, no accounts, no messaging, no social features, no payments. It must also act like a coach: it evolves and rotates my program over time, but it **never changes my program without asking me first**.

## Tech stack
- Progressive Web App (PWA): React + TypeScript + Vite. It must install to my iPhone home screen ("Add to Home Screen") and work fully offline, because gym signal is bad.
- Keep all data on the phone in IndexedDB (use Dexie). No backend, no login.
- The coaching logic below is rule-based and runs on the device. No AI API or internet connection required.
- Mobile-first for a 390px-wide screen and one-handed use: tap targets at least 44px, large numbers, high contrast, dark mode by default with a light mode option.
- Backups: JSON export/import of all data, plus CSV export of my workout history. The data lives only on my phone, so this matters.

## My program (pre-load this exactly as "Block 1")
The four workouts rotate A → B → C → D. Default rest between sets is 60s unless noted.

**Workout A – Legs & Core**
1. Barbell Back Squat: 3 × 12–15
2. Dumbbell Walking Lunge: 3 × 12–15 per leg
3. Seated Leg Press: 3 × 12
4. Machine Seated Leg Extension: 3 × 12–15 per leg
5. Dumbbell Calf Raise: 3 × 20
6. Ab Roller Wheel Rollout: 3 × 12–15
7. DB Goblet Squat to Press: 4 rounds × 30s on / 30s off (interval)

**Workout B – Upper Body**
1. Dumbbell Incline Bench Press: 3 × 12–15
2. Barbell Bent Over Row: 3 × 12–15
3. Dumbbell Seated Shoulder Press: 3 × 12–15
4. Bench Tricep Dip: 3 × 15–20 (bodyweight)
5. Cable Rope Face Pull: 3 × 15
6. Dumbbell Hammer Curl: 3 × 12–15
7. Jump Rope: 4 rounds × 30s on / 30s off (interval)

**Workout C – Posterior Chain & Core**
1. Barbell Deadlift: 3 × 12–15
2. Dumbbell Step Up: 3 × 20 per leg
3. Barbell Hip Thrust: 3 × 12–15
4. Lying Hamstring Curl: 3 × 20
5. Decline Bench Sit Up: 3 × 15–20 (bodyweight)
6. Hanging Leg Raise: 3 × 15 (bodyweight)
7. Cycling: 4 rounds × 30s on / 30s off (interval)

**Workout D – Upper Body**
1. Dumbbell Bench Press: 3 × 12–15
2. Pull Up: 3 × to failure (bodyweight, no rep target)
3. Dumbbell Seated Arnold Press: 3 × 12–15
4. Chest Supported Dumbbell Row: 3 × 12–15
5. Dumbbell Bicep Curl: 3 × 12–15
6. Cable Rope Tricep Extension: 3 × 15
7. Superset, 3 rounds, 60s rest after each round:
   - Dumbbell Lateral Raise: 15 reps
   - Dumbbell Front Raise: 15 reps
8. Battle Rope Alternating Wave: 3 rounds × 30s on / 30s off (interval)

## Features

### 1. Today / Home
- Show the next workout in the A→B→C→D rotation (or the one I scheduled for today) with a big **Start** button.
- Show this week at a glance: workouts done, current streak, total volume.
- Show a badge when the coach has proposals waiting for my review.

### 2. Workout preview
- List each exercise with its target (sets × reps, rest, and suggested weight), the same layout as Trainerize, with a **Start Now** button.

### 3. Active workout logging (make this screen fast)
- For every set: weight (lb) and reps inputs, pre-filled with the approved target weight, or my last weight if there's no target. One tap on a checkmark completes the set.
- Show "Last time: 135 × 12, 135 × 11, 135 × 10" under each exercise.
- **Rest timer** starts automatically when I check a set, using that exercise's rest time. Include +15s / −15s / Skip, a sound and a full-screen flash when it ends, and a countdown visible from anywhere in the workout.
- **Per-leg** exercises label reps as "per leg".
- **Bodyweight** exercises log reps only, with optional added weight. "To failure" sets have no target and just record reps.
- **Interval / cardio** exercises get a built-in interval timer: work and rest countdowns, a round counter, audio cues at 3-2-1. Log rounds completed, with optional distance and calories for Cycling.
- **Supersets** move me through A → B → rest → repeat, and count rounds.
- Add or remove sets, skip an exercise, swap in a different exercise for today only, reorder exercises, and add notes per exercise and per workout. Include a quick "pain / discomfort" flag on any exercise.
- Elapsed workout timer. Keep the screen awake (Screen Wake Lock API).
- Save the in-progress workout after every change, so closing the app or a phone lock never loses data. Resume on reopen.
- **Finish summary**: duration, total volume (weight × reps), sets and reps completed, PRs hit, an effort rating 1–10 (RPE), and comparison to the last time I did this workout. If the coach has new proposals based on this session, link to them here.

### 4. Coach: program evolution and rotation (requires my approval)
The app watches my logged data and suggests changes. **Every change is a proposal I must approve.** Nothing about my program changes on its own.

**Proposal review screen ("Coach" tab)**
- Each proposal shows: what changes (before → after), why (the specific data behind it, e.g. "You hit 15/15/15 at 40 lb in your last 2 sessions"), and which workout(s) it affects.
- Actions: **Accept**, **Edit then accept** (I can adjust the weight, reps or exercise), **Reject**, or **Snooze** (ask again next week).
- When I reject a proposal, the app remembers. It must not suggest the same change again for at least 4 weeks unless the data changes significantly. I can optionally give a reason ("don't like this exercise", "no equipment", "injury"), and the coach uses it, e.g. it never suggests an exercise I've marked "don't like".
- I choose when to be asked in Settings: right after each workout (default), or at a weekly check-in.

**What the coach proposes (each rule has adjustable thresholds in Settings)**
1. **Weight progression (double progression):** if I hit the top of the rep range on every set for 2 sessions in a row, propose more weight: +5 lb for dumbbell, cable and upper-body work, +10 lb for barbell squat, deadlift and hip thrust. For bodyweight moves, propose more reps, then added weight.
2. **Struggling:** if I miss the bottom of the rep range 2 sessions in a row, propose keeping the weight or dropping 5–10%.
3. **Plateau:** if an exercise shows no estimated-1RM or volume improvement for 3 sessions, propose one of: a variation swap (same muscle and movement pattern, e.g. Barbell Back Squat → Front Squat or Bulgarian Split Squat), a rep-range change, or an extra set.
4. **Block rotation:** at the end of each training block (default 6 weeks, adjustable 4–8), propose a new block as one reviewable package:
   - Keep the main compound lifts (squat, deadlift, bench, row, press, pull-up) but change their rep scheme, cycling hypertrophy (12–15) → strength (6–10) → hypertrophy.
   - Swap about one-third of the accessory exercises for variations that train the same muscles.
   - Rotate the conditioning finishers (jump rope, cycling, battle ropes, goblet squat to press, and alternatives like rowing machine, kettlebell swings, sled push).
   - Show the whole new block side by side with the current one. I can accept it all, accept or reject individual changes, or edit before starting it.
5. **Deload:** if my average effort rating stays at 9–10 for a week, or performance drops across several lifts, or every 4th–6th week (setting), propose a deload week: same exercises, about 50% fewer sets, about 10% less weight.
6. **Pain or skipped exercises:** if I flag pain on an exercise, or skip it 2+ times, propose a joint-friendlier or alternative variation.
7. **Muscle balance:** track weekly sets per muscle group (quads, hamstrings, glutes, chest, back, shoulders, biceps, triceps, calves, core). If a group is well below the others for 3+ weeks, propose adding volume for it.
8. **Schedule reality:** if I'm consistently training fewer days per week than the rotation assumes, propose adjusting the rotation or combining workouts so no muscle group gets neglected.

**Weekly check-in**
- Once a week (day is a setting), the app asks a few quick questions: How is your energy (1–5)? Any pain or injuries (body-part picker)? Any equipment you can't access? Has your goal changed (build muscle / get stronger / lose fat / general fitness)? How many days can you train next week?
- The answers feed the rules above. For example, knee pain → propose swapping lunges and step-ups; 3 days available → propose a 3-day rotation for that week.

**Program versioning**
- Every accepted change creates a new program version with a date and a short changelog ("Block 2 started", "DB Bench 40 → 45 lb").
- Show a program history timeline. I can view any past version and **roll back** to it.
- Old workout logs stay linked to the version they were done under.

**Exercise library to support this**
- Each exercise stores: primary and secondary muscle groups, movement pattern (squat, hinge, lunge, horizontal push/pull, vertical push/pull, isolation, core, conditioning), equipment, type (weight + reps, bodyweight, timed/interval, cardio), and a list of alternative exercises.
- Seed alternatives for every exercise in my program, about 3–5 each, using only standard commercial-gym equipment.
- When I swap a variation, its history is tracked separately, but its chart can overlay related variations.

### 5. Progress and personal records
- Per-exercise PRs: heaviest weight, best estimated 1RM (Epley formula), most reps at a given weight, best single-set volume, best session volume. Show a celebration banner the moment I hit a PR mid-workout.
- Per-exercise history page with line charts over time: top weight, estimated 1RM, total volume. Mark the points where the program changed.
- Workout history: a calendar view with completed days marked, plus a list of past sessions. Tap one to view or edit it.
- Weekly and monthly totals: workouts, volume, time trained, streak, sets per muscle group.

### 6. Body stats
- Log body weight, body fat %, and measurements (neck, chest, waist, hips, biceps L/R, thighs L/R, calves), each dated and charted over time.
- Progress photos (front/side/back) stored on the phone with dates, with a side-by-side compare view.

### 7. Manual program management
- I can still edit, duplicate, and create workouts myself at any time. Reorder exercises and set targets, rest, and superset groupings. Manual edits also create a program version.
- Add custom exercises with all the library fields above.
- Weekly schedule: assign workouts to days, or just follow the rotation.

### 8. Settings
- lb/kg toggle, default rest time, sound on/off, theme.
- Coach settings: when to ask (after each workout or weekly), check-in day, block length, deload frequency, weight increments, and the session counts used by the progression and plateau rules.
- Goal (build muscle / get stronger / lose fat / general fitness). It adjusts rep ranges and conditioning in block proposals.
- Backup export/import.

## Out of scope
Apple Health sync (not needed), nutrition tracking, coaching chat or messaging, accounts and cloud sync.

## How to work
1. First, propose the data model (Exercise with alternatives and metadata, ProgramVersion, WorkoutTemplate, TemplateItem with superset group, Session, SetLog, CheckIn, Proposal with status and reason, BodyMetric, ProgressPhoto) and the screen list. Then build.
2. Build in this order: data model + seed data → workout preview → active workout logging with the rest and interval timers → history and PRs → coach engine and proposal review screen → program versioning and rollback → weekly check-in → block rotation → charts → body stats and photos → manual program editing → backup/export.
3. Keep the coach engine as pure, testable functions, separate from the UI. Write unit tests for volume, estimated 1RM, PR detection, every coach rule (progression, struggling, plateau, deload, balance, pain/skip, schedule), the "don't re-suggest rejected changes" logic, and rollback.
4. Add a hidden developer option that generates 12 weeks of fake workout history, so I can see the coach's proposals and the block rotation working without waiting.
5. Run the app and check each screen at iPhone size (390×844) before calling it done.
6. When finished, give me step-by-step instructions to deploy it free (GitHub Pages, Netlify, or Vercel) and install it on my iPhone via Safari → Share → Add to Home Screen.
