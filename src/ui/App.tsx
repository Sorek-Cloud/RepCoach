import { useEffect } from 'react';
import { useRoute, navigate } from './router';
import { useActiveSession, usePendingCount, useSettings } from './hooks';
import { Icon } from './components/ui';
import { setSoundEnabled } from './audio';
import { Today } from './screens/Today';
import { Preview } from './screens/Preview';
import { Workout } from './screens/Workout';
import { Finish } from './screens/Finish';
import { History, SessionDetail } from './screens/History';
import { Coach } from './screens/Coach';
import { CheckInScreen } from './screens/CheckIn';
import { ProgramHistory } from './screens/ProgramHistory';
import { Progress, ExerciseDetail } from './screens/Progress';
import { Body } from './screens/Body';
import { Program, WorkoutEditor } from './screens/Program';
import { Library } from './screens/Library';
import { SettingsScreen } from './screens/Settings';
import { More } from './screens/More';
import { TrainerScreen } from './screens/Trainer';

const TABS = [
  { id: 'today', label: 'Today', icon: Icon.today },
  { id: 'history', label: 'History', icon: Icon.history },
  { id: 'coach', label: 'Coach', icon: Icon.coach },
  { id: 'progress', label: 'Progress', icon: Icon.progress },
  { id: 'more', label: 'More', icon: Icon.menu }
];

const TAB_OF: Record<string, string> = {
  today: 'today',
  preview: 'today',
  history: 'history',
  session: 'history',
  coach: 'coach',
  checkin: 'coach',
  trainer: 'coach',
  versions: 'coach',
  progress: 'progress',
  exercise: 'progress',
  more: 'more',
  body: 'more',
  program: 'more',
  library: 'more',
  settings: 'more'
};

export function App() {
  const route = useRoute();
  const settings = useSettings();
  const pending = usePendingCount();
  const active = useActiveSession();

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', settings.theme === 'light' ? '#f4f5f7' : '#0f1115');
    setSoundEnabled(settings.sound);
  }, [settings.theme, settings.sound]);

  const [r0, r1, r2] = route;
  const inWorkout = r0 === 'workout' || r0 === 'finish';
  let screen;
  switch (r0) {
    case 'preview':
      screen = <Preview workoutId={r1} />;
      break;
    case 'workout':
      screen = <Workout />;
      break;
    case 'finish':
      screen = <Finish sessionId={Number(r1)} />;
      break;
    case 'history':
      screen = <History />;
      break;
    case 'session':
      screen = <SessionDetail id={Number(r1)} />;
      break;
    case 'coach':
      screen = <Coach />;
      break;
    case 'checkin':
      screen = <CheckInScreen />;
      break;
    case 'versions':
      screen = <ProgramHistory versionId={r1 ? Number(r1) : undefined} />;
      break;
    case 'progress':
      screen = <Progress />;
      break;
    case 'exercise':
      screen = <ExerciseDetail id={r1} />;
      break;
    case 'body':
      screen = <Body />;
      break;
    case 'program':
      screen = r1 === 'edit' ? <WorkoutEditor workoutId={r2} /> : <Program />;
      break;
    case 'library':
      screen = <Library />;
      break;
    case 'settings':
      screen = <SettingsScreen />;
      break;
    case 'more':
      screen = <More />;
      break;
    case 'trainer':
      screen = <TrainerScreen mode={r1} arg={r2} />;
      break;
    default:
      screen = <Today />;
  }
  const tab = TAB_OF[r0] ?? 'today';

  return (
    <>
      <div className={`app ${inWorkout ? 'no-tabs' : ''}`}>
        {active && !inWorkout && (
          <button className="card tight row" style={{ width: '100%', borderColor: 'var(--accent)' }} onClick={() => navigate('workout')}>
            <span className="pill accent">In progress</span>
            <span className="grow ellipsis" style={{ textAlign: 'left', fontWeight: 600 }}>
              {active.workoutName}
            </span>
            <span className="chev">{Icon.chev}</span>
          </button>
        )}
        {screen}
      </div>
      {!inWorkout && (
        <nav className="tabbar">
          {TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => navigate(t.id)} aria-label={t.label}>
              {t.icon}
              {t.label}
              {t.id === 'coach' && pending > 0 && <span className="badge">{pending}</span>}
            </button>
          ))}
        </nav>
      )}
    </>
  );
}
