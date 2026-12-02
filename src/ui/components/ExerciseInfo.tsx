import type { Exercise, Muscle } from '../../domain/types';
import { demoVideoUrl } from '../../domain/trainer';
import { Icon } from './ui';

type Level = 'primary' | 'secondary' | undefined;

/** Front and back body outline with the worked muscles highlighted. */
export function MuscleMap({ primary, secondary }: { primary: Muscle[]; secondary: Muscle[] }) {
  const level = (m: Muscle): Level => (primary.includes(m) ? 'primary' : secondary.includes(m) ? 'secondary' : undefined);
  const fill = (m: Muscle) => {
    const l = level(m);
    return l === 'primary' ? 'var(--accent)' : l === 'secondary' ? 'color-mix(in srgb, var(--accent) 38%, var(--surface-2))' : 'var(--mm-base)';
  };
  const pair = (cx: number, dx: number, render: (x: number) => JSX.Element) => (
    <>
      {render(cx - dx)}
      {render(cx + dx)}
    </>
  );
  const body = (cx: number) => (
    <g fill="var(--mm-skin)" stroke="var(--border)" strokeWidth="1">
      <circle cx={cx} cy={20} r={11} />
      <rect x={cx - 5} y={29} width={10} height={8} rx={2} />
      <path d={`M${cx - 25} 40 Q${cx} 33 ${cx + 25} 40 L${cx + 19} 72 L${cx + 16} 102 L${cx - 16} 102 L${cx - 19} 72 Z`} />
      {pair(cx, 31, (x) => <rect key={x} x={x - 6} y={42} width={12} height={40} rx={6} />)}
      {pair(cx, 34, (x) => <rect key={x} x={x - 5} y={80} width={10} height={34} rx={5} />)}
      {pair(cx, 10, (x) => <rect key={x} x={x - 9} y={100} width={18} height={52} rx={8} />)}
      {pair(cx, 10, (x) => <rect key={x} x={x - 6.5} y={150} width={13} height={42} rx={6} />)}
    </g>
  );
  const front = 52;
  const back = 148;
  const cardio = primary.includes('cardio') || secondary.includes('cardio');
  return (
    <svg className="muscle-map" viewBox="0 0 200 212" role="img" aria-label={`Muscles worked: ${[...primary, ...secondary].join(', ')}`}>
      {body(front)}
      {body(back)}
      {/* front */}
      <g>
        {pair(front, 25, (x) => <ellipse key={x} cx={x} cy={46} rx={8} ry={8} fill={fill('shoulders')} />)}
        {pair(front, 10, (x) => <ellipse key={x} cx={x} cy={54} rx={10} ry={8} fill={fill('chest')} />)}
        {pair(front, 31, (x) => <ellipse key={x} cx={x} cy={63} rx={5} ry={12} fill={fill('biceps')} />)}
        <rect x={front - 9} y={65} width={18} height={33} rx={5} fill={fill('core')} />
        {pair(front, 10, (x) => <ellipse key={x} cx={x} cy={124} rx={8} ry={21} fill={fill('quads')} />)}
        {pair(front, 10, (x) => <ellipse key={x} cx={x} cy={168} rx={4.5} ry={13} fill={fill('calves')} />)}
      </g>
      {/* back */}
      <g>
        <ellipse cx={back} cy={44} rx={15} ry={6} fill={fill('back')} />
        {pair(back, 11, (x) => <ellipse key={x} cx={x} cy={66} rx={10} ry={17} fill={fill('back')} />)}
        {pair(back, 25, (x) => <ellipse key={x} cx={x} cy={46} rx={8} ry={8} fill={fill('shoulders')} />)}
        {pair(back, 31, (x) => <ellipse key={x} cx={x} cy={63} rx={5} ry={12} fill={fill('triceps')} />)}
        <rect x={back - 7} y={86} width={14} height={12} rx={4} fill={fill('core')} />
        {pair(back, 9, (x) => <ellipse key={x} cx={x} cy={110} rx={9} ry={9} fill={fill('glutes')} />)}
        {pair(back, 10, (x) => <ellipse key={x} cx={x} cy={134} rx={7} ry={16} fill={fill('hamstrings')} />)}
        {pair(back, 10, (x) => <ellipse key={x} cx={x} cy={168} rx={6} ry={13} fill={fill('calves')} />)}
      </g>
      <text x={front} y={208} textAnchor="middle" className="mm-label">
        Front
      </text>
      <text x={back} y={208} textAnchor="middle" className="mm-label">
        Back
      </text>
      {cardio && (
        <g transform="translate(91 6)">
          <path d="M9 16s-8-4.8-8-10A4.4 4.4 0 019 3.6 4.4 4.4 0 0117 6c0 5.2-8 10-8 10z" fill="var(--bad)" />
        </g>
      )}
    </svg>
  );
}

/** Reference card for an exercise: muscles worked plus a demo video link. */
export function ExerciseInfo({ ex, onAsk }: { ex: Exercise; onAsk?: () => void }) {
  const cardio = ex.primary.includes('cardio');
  return (
    <div className="exercise-info">
      <MuscleMap primary={ex.primary} secondary={ex.secondary} />
      <div className="mm-legend">
        <span>
          <i className="dot primary" /> Main: {ex.primary.filter((m) => m !== 'cardio').join(', ') || (cardio ? 'conditioning' : '—')}
        </span>
        {ex.secondary.length > 0 && (
          <span>
            <i className="dot secondary" /> Also: {ex.secondary.join(', ')}
          </span>
        )}
      </div>
      <div className="tiny muted" style={{ textAlign: 'center', marginBottom: 12, textTransform: 'capitalize' }}>
        {ex.pattern.replace('-', ' ')} · {ex.equipment.join(', ')}
        {ex.perSide ? ' · each side' : ''}
      </div>
      <a className="btn block" href={demoVideoUrl(ex.name)} target="_blank" rel="noopener noreferrer">
        {Icon.play} Watch a demo (YouTube)
      </a>
      {onAsk && (
        <button className="btn ghost block" style={{ marginTop: 8 }} onClick={onAsk}>
          {Icon.chat} Ask the trainer for form cues
        </button>
      )}
    </div>
  );
}
