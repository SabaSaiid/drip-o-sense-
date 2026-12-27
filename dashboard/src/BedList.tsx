import { useState, type FormEvent } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { Selector } from '@astryxdesign/core/Selector';
import { api } from './api.ts';
import { LABELS, toneOf, type Bed } from './urgency.ts';

export type Profile = { id: number; name: string };

function Start({ bed, profiles }: { bed: Bed; profiles: Profile[] }) {
  const [profile, setProfile] = useState(String(profiles[0]?.id ?? 1));
  const [rate, setRate] = useState<number | null>(null);
  const [error, setError] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    api(`/beds/${bed.id}/infusions`, 'POST', { profileId: Number(profile), expectedMlH: rate })
      .then(() => setError(''), (x) => setError(x.message));
  };
  return (
    <form onSubmit={submit} className="row">
      <Selector label="Bag type" isLabelHidden value={profile} onChange={(v) => v && setProfile(v)}
        options={profiles.map((p) => ({ value: String(p.id), label: p.name }))} />
      <NumberInput label="Set rate in mL per hour" isLabelHidden placeholder="mL/h" value={rate} onChange={setRate} min={1} max={1000} width={90} />
      <Button type="submit" variant="primary" label="Start" />
      {error && <p role="alert" className="alarm-line">{error}</p>}
    </form>
  );
}

export default function BedList({ beds, profiles, selected, onSelect, demo }: {
  beds: Bed[]; profiles: Profile[]; selected: number | null; onSelect: (id: number) => void; demo: boolean;
}) {
  const [actionError, setActionError] = useState('');
  const run = (fn: () => Promise<unknown>) =>
    fn().then(() => setActionError(''), (err) => setActionError(err instanceof Error ? err.message : 'Action failed'));
  return (
    <ul className="beds">
      {actionError && <li role="alert" className="alarm-line">{actionError}</li>}
      {beds.map((bed) => (
        <li key={bed.id} className="bed" data-tone={toneOf(bed)} aria-current={bed.id === selected}>
          <header>
            <button className="pick" onClick={() => onSelect(bed.id)}>Bed {bed.label}</button>
            <span className="soft">{bed.online ? (bed.live ? `Battery ${bed.live.battery}%` : 'Idle') : 'Offline'}</span>
          </header>
          {bed.live && (bed.infusionId || bed.live.state !== 'idle') ? (
            <>
              <p className="big">{bed.live.minutesLeft != null ? `${Math.round(bed.live.minutesLeft)} min left` : 'Time unknown'}</p>
              <p className="soft">
                {Math.round(bed.live.volumeMl)} mL, {bed.live.rateMlH != null ? `${Math.round(bed.live.rateMlH)} mL/h` : 'measuring rate'}
              </p>
            </>
          ) : (
            bed.online && <p className="soft">Idle</p>
          )}
          {bed.alarms.map((a) => (
            <div key={a.id} className="alarm-line">
              <span>{LABELS[a.type] ?? a.type}</span>
              {a.ackedAt ? <span className="soft">Seen</span>
                : <Button size="sm" label="Acknowledge" isDisabled={demo} clickAction={() => run(() => api(`/alarms/${a.id}/ack`, 'POST'))} />}
            </div>
          ))}
          {!demo && bed.id === selected && (bed.infusionId
            ? <Button size="sm" label="End infusion" clickAction={() => run(() => api(`/infusions/${bed.infusionId}`, 'DELETE'))} />
            : <Start bed={bed} profiles={profiles} />)}
        </li>
      ))}
    </ul>
  );
}
