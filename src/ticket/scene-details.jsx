/**
 * "Scene details" on a Jira ticket: what Jira has no field for. The title and the shoot day
 * are the ticket's own title and due date, so they are not here.
 */
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, HelperMessage, Inline, Label, LoadingButton, SectionMessage, Select, Spinner, Stack, Text, Textfield,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { RESOLVERS } from '../shared/contracts.js';
import { formatDay } from '../shared/dates.js';

const SETTINGS = [
  { label: 'Inside (INT)', value: 'INT' },
  { label: 'Outside (EXT)', value: 'EXT' },
];
const TIMES = [
  { label: 'Day', value: 'DAY' },
  { label: 'Night', value: 'NIGHT' },
];
const optionFor = (options, value) => options.find((option) => option.value === value);
const splitNames = (text) => text.split(',').map((name) => name.trim()).filter(Boolean);

/** Like invoke(), but a failure is an answer with a message instead of an exception. */
async function ask(name, payload) {
  try {
    return await invoke(name, payload);
  } catch (error) {
    console.error('Rain Plan: no answer', error);
    return { ok: false, error: { message: 'Rain Plan did not answer. Refresh the page and try again.' } };
  }
}

function Details({ ticket, onChange }) {
  const { scene, inShoot, dueDate, knownCast } = ticket;
  const [fields, setFields] = useState({
    cast: scene?.cast.join(', ') ?? '',
    location: scene?.location ?? '',
    setting: scene?.setting ?? 'INT',
    time: scene?.time ?? 'DAY',
    minutes: String(scene?.minutes ?? 60),
  });
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState(null);
  const set = (name) => (value) => setFields((current) => ({ ...current, [name]: value }));

  const run = async (name, payload, message) => {
    setBusy(name);
    setResult(null);
    const answer = await ask(name, payload);
    setBusy('');
    setResult(answer.ok ? { message } : { problem: answer.error.message });
    if (answer.ok) onChange(answer);
  };
  const save = () =>
    run(
      RESOLVERS.saveSceneDetails,
      { ...fields, cast: splitNames(fields.cast), minutes: Number(fields.minutes) },
      inShoot ? 'Saved.' : 'Added to the shoot. You can now see it in Rain Plan.',
    );

  return (
    <Stack space="space.150">
      {!inShoot && <Text>Fill these in to make this ticket a scene of the shoot.</Text>}
      <Text>{dueDate ? `Shoot day: ${formatDay(dueDate)}, from the due date.` : 'Set a due date on this ticket. It is the shoot day.'}</Text>
      <Stack>
        <Label labelFor="scene-cast">Cast</Label>
        <Textfield id="scene-cast" defaultValue={fields.cast} onChange={(e) => set('cast')(e.target.value)} />
        <HelperMessage>{`Separate names with commas.${knownCast.length ? ` In this shoot: ${knownCast.join(', ')}.` : ''}`}</HelperMessage>
      </Stack>
      <Stack>
        <Label labelFor="scene-location">Location</Label>
        <Textfield id="scene-location" defaultValue={fields.location} onChange={(e) => set('location')(e.target.value)} />
      </Stack>
      <Stack>
        <Label labelFor="scene-setting">Inside or outside</Label>
        <Select
          inputId="scene-setting"
          options={SETTINGS}
          defaultValue={optionFor(SETTINGS, fields.setting)}
          onChange={(option) => set('setting')(option.value)}
        />
      </Stack>
      <Stack>
        <Label labelFor="scene-time">Day or night</Label>
        <Select inputId="scene-time" options={TIMES} defaultValue={optionFor(TIMES, fields.time)} onChange={(option) => set('time')(option.value)} />
      </Stack>
      <Stack>
        <Label labelFor="scene-minutes">Minutes</Label>
        <Textfield id="scene-minutes" type="number" defaultValue={fields.minutes} onChange={(e) => set('minutes')(e.target.value)} />
      </Stack>
      {result?.problem && (
        <SectionMessage appearance="error">
          <Text>{result.problem}</Text>
        </SectionMessage>
      )}
      {result?.message && (
        <SectionMessage appearance="success">
          <Text>{result.message}</Text>
        </SectionMessage>
      )}
      <Inline space="space.100">
        <LoadingButton appearance="primary" isLoading={busy === RESOLVERS.saveSceneDetails} isDisabled={Boolean(busy)} onClick={save}>
          {inShoot ? 'Save' : 'Add to shoot'}
        </LoadingButton>
        {inShoot && (
          <Button
            appearance="subtle"
            isDisabled={Boolean(busy)}
            onClick={() => run(RESOLVERS.removeScene, {}, 'Taken out of the shoot. The ticket itself did not change.')}
          >
            Take out of shoot
          </Button>
        )}
      </Inline>
    </Stack>
  );
}

function App() {
  const [ticket, setTicket] = useState(null);
  useEffect(() => {
    ask(RESOLVERS.getSceneDetails).then(setTicket);
  }, []);

  if (!ticket) return <Spinner label="Loading scene details" />;
  if (!ticket.ok) return <Text>{ticket.error.message}</Text>;
  return <Details ticket={ticket} onChange={setTicket} />;
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
