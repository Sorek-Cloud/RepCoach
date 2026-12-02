import { useLiveQuery } from 'dexie-react-hooks';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { db, type TrainerThread } from '../../db/db';
import { chatItems, currentThread, getApiKey, newThread, sendToTrainer, type AppContext } from '../../ai/trainer';
import { useSettings } from '../hooks';
import { navigate } from '../router';
import { Header, Icon } from '../components/ui';

/** Minimal, safe rendering of **bold** and bullet lists. */
function RichText({ text }: { text: string }) {
  const inline = (s: string) =>
    s.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith('**') && part.endsWith('**') ? <b key={i}>{part.slice(2, -2)}</b> : <Fragment key={i}>{part}</Fragment>));
  const out: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const items = list.items.map((t, i) => <li key={i}>{inline(t)}</li>);
    out.push(list.ordered ? <ol key={out.length}>{items}</ol> : <ul key={out.length}>{items}</ul>);
    list = null;
  };
  for (const raw of text.split('\n')) {
    const line = raw.replace(/^#{1,6}\s+/, '');
    const b = line.match(/^\s*[-•*]\s+(.*)$/);
    const n = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (b || n) {
      const ordered = !!n;
      if (!list || list.ordered !== ordered) {
        flush();
        list = { ordered, items: [] };
      }
      list.items.push((b ?? n)![1]);
    } else {
      flush();
      if (line.trim()) out.push(<p key={out.length}>{inline(line)}</p>);
    }
  }
  flush();
  return <>{out}</>;
}

export interface Starter {
  label: string;
  text: string;
}

/**
 * The trainer conversation. Used as a page (Coach → Trainer) and as a full-screen
 * overlay during a workout, so the workout (and its rest timer) keeps running.
 */
export function TrainerChat({
  context,
  effort = 'medium',
  starters = [],
  autoSend,
  initialInput = '',
  onClose,
  onAutoSent,
  overlay
}: {
  context: AppContext;
  effort?: 'low' | 'medium' | 'high';
  starters?: Starter[];
  autoSend?: string;
  initialInput?: string;
  onClose?: () => void;
  onAutoSent?: () => void;
  overlay?: boolean;
}) {
  const settings = useSettings();
  const pending = useLiveQuery(() => db.proposals.where('status').equals('pending').toArray(), []);
  const [thread, setThread] = useState<TrainerThread | undefined>();
  const [loaded, setLoaded] = useState(false);
  const [live, setLive] = useState('');
  const [activity, setActivity] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState(initialInput);
  const sent = useRef(false);
  const end = useRef<HTMLDivElement>(null);
  const ready = !!settings.trainerEnabled && !!getApiKey();

  useEffect(() => {
    void currentThread().then((t) => {
      setThread(t);
      setLoaded(true);
    });
  }, []);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [thread?.messages.length, live, activity, busy]);

  const send = async (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    setError(null);
    setInput('');
    try {
      const final = await sendToTrainer({
        text: t,
        context,
        effort,
        onUpdate: (th, liveText, act) => {
          setThread({ ...th, messages: [...th.messages] });
          setLive(liveText);
          if (act !== undefined || liveText) setActivity(act);
        }
      });
      setThread({ ...final, messages: [...final.messages] });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setInput(t);
      setThread(await currentThread());
    } finally {
      setBusy(false);
      setLive('');
      setActivity(undefined);
    }
  };

  useEffect(() => {
    if (autoSend && loaded && ready && !sent.current) {
      sent.current = true;
      onAutoSent?.();
      void send(autoSend);
    }
  }, [autoSend, loaded, ready]);

  const items = chatItems(thread);
  const proposalOpen = (id: number) => pending?.some((p) => p.id === id);

  const header = (
    <Header
      title="Trainer"
      sub={thread && thread.cost > 0 ? `This chat ≈ $${thread.cost.toFixed(2)}` : 'AI coach · asks before changing anything'}
      onBack={onClose ?? true}
      right={
        ready && items.length > 0 ? (
          <button
            className="btn sm"
            disabled={busy}
            onClick={async () => {
              setThread(await newThread());
              setError(null);
            }}
          >
            New chat
          </button>
        ) : undefined
      }
    />
  );

  if (!ready) {
    return (
      <div className={overlay ? 'trainer-overlay' : 'trainer-page'}>
        {header}
        <div className="card">
          <h2>Set up your AI trainer</h2>
          <p className="small muted">
            The trainer is an AI coach (Claude, by Anthropic) that reads your logs, answers questions, coaches you during workouts and reviews your week. It can suggest program changes, but they
            only happen when you approve them in the Coach tab.
          </p>
          <p className="small muted">It’s off by default. To turn it on you need your own Anthropic API key. Using it sends your workout data to Anthropic.</p>
          {overlay ? (
            <div className="small">Set it up in More → Settings & backup → AI trainer.</div>
          ) : (
            <button className="btn primary block" onClick={() => navigate('settings')}>
              Open Settings
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={overlay ? 'trainer-overlay' : 'trainer-page'}>
      {header}
      <div className="chat">
        {items.length === 0 && !busy && (
          <div className="chat-empty">
            <div style={{ color: 'var(--accent)' }}>{Icon.chat}</div>
            <div className="small muted">Ask about your training, technique, aches and pains, or your weight goal.</div>
          </div>
        )}
        {items.map((it, i) =>
          it.text ? (
            <div key={i} className={`bubble ${it.role}`}>
              {it.role === 'assistant' ? <RichText text={it.text} /> : it.text}
            </div>
          ) : it.activity ? (
            <div key={i} className="chat-activity">
              {it.activity}
            </div>
          ) : it.proposalId !== undefined ? (
            <button key={i} className="card row proposal-link" onClick={() => navigate('coach')}>
              <span style={{ color: 'var(--accent)' }}>{Icon.coach}</span>
              <div className="grow" style={{ textAlign: 'left' }}>
                <div style={{ fontWeight: 700 }}>{proposalOpen(it.proposalId) ? 'Suggestion waiting for your approval' : 'Suggestion (already handled)'}</div>
                <div className="small muted">Nothing changes until you accept it in the Coach tab.</div>
              </div>
              <span className="chev">{Icon.chev}</span>
            </button>
          ) : null
        )}
        {busy && (
          <div className="bubble assistant">
            {live ? <RichText text={live} /> : <span className="typing">{activity ?? 'Thinking'}…</span>}
          </div>
        )}
        {error && <div className="chat-error">{error}</div>}
        <div ref={end} />
      </div>

      <div className="chat-input">
        {items.length === 0 && !busy && starters.length > 0 && (
          <div className="starters">
            {starters.map((s) => (
              <button key={s.label} className="chip" onClick={() => void send(s.text)}>
                {s.label}
              </button>
            ))}
          </div>
        )}
        <div className="row" style={{ gap: 8, alignItems: 'flex-end' }}>
          <textarea
            className="input grow"
            rows={1}
            placeholder="Ask your trainer…"
            value={input}
            disabled={busy}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void send(input);
              }
            }}
          />
          <button className="btn primary send-btn" aria-label="Send" disabled={busy || !input.trim()} onClick={() => void send(input)}>
            {Icon.send}
          </button>
        </div>
      </div>
    </div>
  );
}

const CHAT_STARTERS: Starter[] = [
  { label: 'How am I progressing?', text: 'How am I progressing overall? Anything I should change?' },
  { label: 'Am I on track for my weight goal?', text: 'Am I on track for my body-weight goal? What should I adjust in training or nutrition?' },
  { label: 'Something hurts', text: 'I have some pain I want help with. Ask me what you need to know.' },
  { label: 'Plan my week', text: 'What should my training look like this week?' }
];

/** Route: #/trainer, #/trainer/review, #/trainer/briefing/<workoutId>, #/trainer/recap/<sessionId>. */
export function TrainerScreen({ mode, arg }: { mode?: string; arg?: string }) {
  const version = useLiveQuery(async () => {
    const m = await db.meta.get('activeVersion');
    return m ? db.versions.get(m.value as number) : undefined;
  }, []);
  const session = useLiveQuery(async () => (mode === 'recap' && arg ? db.sessions.get(Number(arg)) : undefined), [mode, arg]);
  let autoSend: string | undefined;
  let context: AppContext = { screen: 'chat' };
  if (mode === 'review') {
    context = { screen: 'review' };
    autoSend =
      'Give me my weekly review: what I did this past week vs. my plan, progress and PRs, consistency, effort and recovery, body weight vs. my goal, any pain flags, and the 2–3 things to focus on next week. Propose program changes only if the data clearly supports them.';
  } else if (mode === 'briefing' && arg) {
    if (!version) return null;
    const w = version.workouts.find((x) => x.id === arg);
    context = { screen: 'preview', detail: `about to start workout ${arg}${w ? ` (${w.name})` : ''}` };
    autoSend = `Brief me for today's workout ${arg}${w ? ` (${w.name})` : ''}: target weights for each lift based on my last sessions, what to focus on, and anything to watch given recent pain or fatigue. Keep it tight.`;
  } else if (mode === 'recap' && arg) {
    if (!session) return null;
    context = { screen: 'finish', detail: `just finished ${session.workoutName}` };
    autoSend = `I just finished ${session.workoutName}. Give me a short recap: how it went vs. last time, any PRs, effort, and the one thing to focus on next time.`;
  }
  return (
    <TrainerChat
      key={`${mode}-${arg}`}
      context={context}
      starters={CHAT_STARTERS}
      autoSend={autoSend}
      // Don't re-send the briefing/review if the user comes back to this page.
      onAutoSent={() => history.replaceState(null, '', '#/trainer')}
      onClose={() => {
        if (history.length > 1) history.back();
        else navigate('coach', true);
      }}
    />
  );
}
