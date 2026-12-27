import { Component, lazy, Suspense, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Cabinet } from '@lucasmarkes/hairline/react';
import { api } from './api.ts';
import BedList, { type Profile } from './BedList.tsx';
import { demoBeds } from './demo.ts';
import { LABELS, urgency, type Bed } from './urgency.ts';

const Ward3D = lazy(() => import('./Ward3D.tsx'));
const Device3D = lazy(() => import('./Device3D.tsx'));
type Logged = { id: number; type: string; raisedAt: number; clearedAt: number | null; ackedBy: string | null; bed: string | null };

class SceneErrorBoundary extends Component<{ fallback: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <p className="soft" role="alert">{this.props.fallback}</p> : this.props.children; }
}

function Login({ onDone, onDemo }: { onDone: () => void; onDemo: () => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    api('/login', 'POST', { username, password }).then(onDone, (x) => setError(x.message));
  };
  return (
    <main className="login">
      <Cabinet />
      <h1>Drip-Sense ward</h1>
      <form onSubmit={submit} className="login" style={{ margin: 0, padding: 0 }}>
        <TextInput label="Name" value={username} onChange={setUsername} autoComplete="username" />
        <TextInput label="Password" type="password" value={password} onChange={setPassword} autoComplete="current-password" />
        <Button type="submit" variant="primary" label="Log in" />
      </form>
      <Button label="Open the simulated ward" onClick={onDemo} />
      {error && <p role="alert" className="alarm-line">{error}</p>}
    </main>
  );
}

export default function App() {
  const [demo, setDemo] = useState(() => new URLSearchParams(location.search).has('demo'));
  const [beds, setBeds] = useState<Bed[] | null>(null);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [view, setView] = useState(() => new URLSearchParams(location.search).get('view') ?? 'ward');
  const [selected, setSelected] = useState<number | null>(null);
  const [log, setLog] = useState<Logged[]>([]);
  const [loggedOut, setLoggedOut] = useState(false);
  const [link, setLink] = useState(true);
  const [session, setSession] = useState(0);

  useEffect(() => {
    if (demo) {
      const began = Date.now();
      const tick = () => setBeds(demoBeds((Date.now() - began) / 1000));
      tick();
      setLoggedOut(false);
      const timer = setInterval(tick, 1000);
      return () => clearInterval(timer);
    }
    let source: EventSource | undefined;
    let closed = false;
    Promise.all([api<Bed[]>('/beds'), api<Profile[]>('/profiles')]).then(([b, p]) => {
      if (closed) return;
      setBeds(b), setProfiles(p), setLoggedOut(false);
      source = new EventSource('/api/events');
      source.onopen = () => setLink(true);
      source.onmessage = (e) => {
        try { setBeds(JSON.parse(e.data)); } catch { /* ignore malformed frame */ }
      };
      source.onerror = () => {
        setLink(false);
        api('/beds').catch((err) => {
          if (!closed && err instanceof Error && /log in/i.test(err.message)) {
            source?.close();
            setLoggedOut(true);
          }
        });
      };
    }, () => { if (!closed) setLoggedOut(true); });
    return () => { closed = true; source?.close(); };
  }, [session, demo]);

  const alarmKey = beds ? beds.map((b) => `${b.id}:${b.alarms.map((a) => `${a.id}-${a.ackedAt ?? 0}`).join(',')}`).join('|') : '';
  useEffect(() => {
    if (view === 'history' && !demo) api<Logged[]>('/alarms').then(setLog, () => {});
  }, [view, demo, alarmKey]);

  if (loggedOut) return <Login onDone={() => setSession(session + 1)} onDemo={() => setDemo(true)} />;
  if (!beds) return <p className="page">Loading</p>;
  const sorted = [...beds].sort((a, b) => urgency(a) - urgency(b) || a.label.localeCompare(b.label, undefined, { numeric: true }));
  const leave = () => {
    if (demo) { setDemo(false); setBeds(null); return; }
    api('/logout', 'POST').catch(() => {}).finally(() => { setBeds(null); setSession((s) => s + 1); });
  };
  return (
    <main className="page">
      <header className="bar">
        <h1>Drip-Sense</h1>
        <div className="row">
          <SegmentedControl label="View" value={view} onChange={setView}>
            <SegmentedControlItem value="ward" label="Ward" />
            <SegmentedControlItem value="device" label="Device" />
            <SegmentedControlItem value="history" label="History" />
          </SegmentedControl>
          <Button variant="ghost" label={demo ? 'Leave demo' : 'Log out'} onClick={leave} />
        </div>
      </header>
      <Banner status="warning" container="card"
        title={demo ? 'Simulated beds, 30 times faster than life. Not a medical device.' : 'Unvalidated prototype, not a medical device. Keep checking drips.'} />
      {!link && !demo && <Banner status="error" title="Connection to the hub lost. This screen is out of date." />}
      <Suspense fallback={<p className="soft">Loading 3D view</p>}>
        {view === 'ward' && (
          <div className="ward">
            <div className="stage">
              <SceneErrorBoundary fallback="3D ward view unavailable.">
                <Ward3D beds={beds} selected={selected} onSelect={setSelected} />
              </SceneErrorBoundary>
            </div>
            <BedList beds={sorted} profiles={profiles} selected={selected} onSelect={setSelected} demo={demo} />
          </div>
        )}
        {view === 'device' && (
          <SceneErrorBoundary fallback="3D device view unavailable.">
            <Device3D />
          </SceneErrorBoundary>
        )}
      </Suspense>
      {view === 'history' && (
        <table className="history">
          <thead><tr><th>Time</th><th>Bed</th><th>Alarm</th><th>Cleared</th><th>Seen by</th></tr></thead>
          <tbody>
            {log.map((a) => (
              <tr key={a.id}>
                <td>{new Date(a.raisedAt).toLocaleString()}</td><td>{a.bed}</td><td>{LABELS[a.type] ?? a.type}</td>
                <td>{a.clearedAt ? new Date(a.clearedAt).toLocaleTimeString() : 'Open'}</td><td>{a.ackedBy}</td>
              </tr>
            ))}
            {!log.length && <tr><td colSpan={5}>{demo ? 'The demo keeps no history.' : 'No alarms yet.'}</td></tr>}
          </tbody>
        </table>
      )}
    </main>
  );
}
