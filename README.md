# RepCoach

A personal workout tracker for iPhone that replaces Trainerize. It runs as a home-screen web app (PWA), works offline, and keeps all data on your phone. Its built-in coach suggests program changes, and **nothing changes until you approve it**.

## What's inside

- **Your Trainerize program, pre-loaded** as Block 1: Workouts A–D rotating A → B → C → D, including the lateral/front raise superset and the interval finishers.
- **Workout logging:** weight × reps pre-filled from your target or last session, plus "Last time" under each exercise. The rest timer starts automatically (±15s, skip, 3‑2‑1 beeps, full-screen flash). You also get an interval timer, supersets, per-leg labels, bodyweight and to-failure sets, today-only swaps, skip, a pain flag, notes, reordering and add/remove sets. The screen stays awake, and progress is saved after every tap.
- **PRs:** heaviest weight, estimated 1RM (Epley), most reps at a weight, best set volume and best session volume. You see a banner the moment you hit one.
- **Progress:** a chart per exercise with program changes marked, weekly volume, sets per muscle group, a calendar history, streaks, and a summary when you finish each workout.
- **Body:** weight, body fat, 9 measurements, and progress photos with side-by-side comparison.
- **Coach (rule-based, on-device):** suggests weight increases, help when you're struggling, plateau breakers, new blocks every 4–8 weeks (main lifts change rep scheme, about a third of accessories swap, finishers rotate), deloads, pain/skip/equipment swaps, muscle-balance fixes, and a 3-day schedule when you train less. You can Accept, Edit, Snooze or Reject each one. Rejections are remembered, and exercises you dislike are never suggested.
- **Program versions:** every change is saved as a version you can view or roll back to.
- **Weekly check-in:** energy, pain areas, unavailable equipment, goal and days available. Your answers feed the coach.
- **Backups:** JSON export/import of everything (including photos) and CSV export of your history.

Developer preview: Settings → tap "RepCoach" 5 times → *Generate 12 weeks of fake history*, then open the Coach tab. Use *Reset all data* afterwards.

## Put it on your iPhone (free, via GitHub Pages)

1. Create an empty GitHub repository, e.g. `repcoach` (private is fine if your plan supports Pages for private repos; otherwise make it public — no personal data is in the code).
2. Push this folder to its `main` branch.
3. In the repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**. The included workflow tests, builds and deploys on every push.
4. Open the Pages URL (e.g. `https://<you>.github.io/repcoach/`) in **Safari** on your iPhone.
5. Tap **Share → Add to Home Screen**. Launch it from the home-screen icon from now on. It works offline after the first load.

Note: iOS keeps home-screen app data separately from Safari tabs, so always use the home-screen icon. Export a backup every couple of weeks (Settings → Export full backup → save to Files/iCloud Drive).

## Develop

```bash
npm install
npm run dev      # local dev server (use --host URL on your phone on the same Wi-Fi)
npm test         # coach + calculation unit tests (vitest)
npm run build    # production build in dist/
```

Code map:

- `src/domain/` holds pure logic with no UI: `coach.ts` (all coach rules), `calc.ts` (volume, e1RM, PRs), `program.ts` (versioning, apply changes, rollback), `library.ts` (≈120 exercises with alternatives and pain mapping), `seed.ts` (your program), `fakeHistory.ts`, and `domain.test.ts`.
- `src/db/` holds the Dexie (IndexedDB) schema and actions.
- `src/ui/` holds the React screens and components.
