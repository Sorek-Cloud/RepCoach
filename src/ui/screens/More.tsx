import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { DAY } from '../../domain/calc';
import { navigate } from '../router';
import { Header, Icon } from '../components/ui';

export function More() {
  const lastBackup = useLiveQuery(async () => ((await db.meta.get('lastBackup'))?.value as number | undefined) ?? 0, []);
  const sessions = useLiveQuery(() => db.sessions.count(), []);
  const needsBackup = (sessions ?? 0) > 0 && lastBackup !== undefined && Date.now() - lastBackup > 14 * DAY;
  const items = [
    ['body', 'Body stats & photos', 'Weight, body fat, measurements, progress photos'],
    ['program', 'Program & schedule', 'Edit workouts, rotation and weekly schedule'],
    ['versions', 'Program history', 'Every version, with rollback'],
    ['library', 'Exercise library', 'Alternatives, custom exercises, dislikes'],
    ['trainer', 'AI trainer', 'Chat, workout coaching, weekly review'],
    ['checkin', 'Weekly check-in', 'Tell the coach how you’re doing'],
    ['settings', 'Settings & backup', 'Units, coach rules, export/import']
  ];
  return (
    <>
      <Header title="More" />
      {needsBackup && (
        <button className="card row" style={{ width: '100%', textAlign: 'left', borderColor: 'var(--warn)' }} onClick={() => navigate('settings')}>
          <div className="grow">
            <div style={{ fontWeight: 700 }}>Back up your data</div>
            <div className="small muted">{lastBackup ? 'It’s been over 2 weeks since your last backup.' : 'You haven’t exported a backup yet.'}</div>
          </div>
          <span className="chev">{Icon.chev}</span>
        </button>
      )}
      <div className="list">
        {items.map(([to, title, sub]) => (
          <button key={to} className="list-item" onClick={() => navigate(to)}>
            <div className="grow">
              <div className="title">{title}</div>
              <div className="small muted">{sub}</div>
            </div>
            <span className="chev">{Icon.chev}</span>
          </button>
        ))}
      </div>
    </>
  );
}
