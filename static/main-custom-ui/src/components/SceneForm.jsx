import React, { useEffect, useRef, useState } from 'react';
import { MAX_MINUTES_PER_DAY } from '../../../../src/shared/contracts.js';
import { castNames } from '../lib/plan.js';

const splitNames = (text) => text.split(',').map((name) => name.trim()).filter(Boolean);

/**
 * Adds a scene, or edits the one given as "before". The backend checks every field again.
 *
 * onSave resolves with a problem to show, or '' once the scene is saved. Nothing the user
 * typed is lost when there is a problem.
 */
export default function SceneForm({ before, schedule, firstDate, busy, onSave, onClose }) {
  // Kept from when the form opened, so that a background update cannot change it halfway.
  const [known] = useState(() => castNames(schedule.scenes));
  const [locations] = useState(() => [...new Set(schedule.scenes.map((scene) => scene.location))].sort());
  const [fields, setFields] = useState(
    () => before ?? { title: '', location: '', setting: 'INT', time: 'DAY', minutes: 60, shootDate: firstDate, cast: [] },
  );
  const [newNames, setNewNames] = useState('');
  const [problem, setProblem] = useState('');
  // The same ID for every attempt, so that trying again cannot create a second issue.
  const [createId] = useState(() => crypto.randomUUID());
  const attempted = useRef(false);
  const box = useRef(null);
  const saving = busy === 'scene';

  // The form opens above the board, which may be scrolled out of view.
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest' });
  }, []);

  const set = (name) => (event) => setFields((f) => ({ ...f, [name]: event.target.value }));
  const toggle = (name) =>
    setFields((f) => ({ ...f, cast: f.cast.includes(name) ? f.cast.filter((other) => other !== name) : [...f.cast, name] }));

  const submit = async (event) => {
    event.preventDefault();
    const { title, location, setting, time, minutes, shootDate, cast } = fields;
    const scene = { title, location, setting, time, shootDate, minutes: Number(minutes), cast: [...cast, ...splitNames(newNames)] };
    const retry = attempted.current;
    attempted.current = true;
    setProblem('');
    setProblem(await onSave({ scene, before, createId, retry }));
  };

  return (
    <form className="panel scene-form" ref={box} onSubmit={submit} aria-labelledby="scene-form-heading">
      <h2 id="scene-form-heading">{before ? `Edit scene ${before.sceneNumber}` : 'Add a scene'}</h2>
      <div className="scene-form__fields">
        <label>
          Title
          <input required autoFocus maxLength={200} value={fields.title} onChange={set('title')} />
        </label>
        <label>
          Location
          <input required maxLength={200} list="scene-locations" value={fields.location} onChange={set('location')} />
          <datalist id="scene-locations">
            {locations.map((location) => (
              <option key={location} value={location} />
            ))}
          </datalist>
        </label>
        <label>
          Shoot day
          <input required type="date" value={fields.shootDate} onChange={set('shootDate')} />
        </label>
        <label>
          Minutes
          <input required type="number" min={1} max={MAX_MINUTES_PER_DAY} step={1} value={fields.minutes} onChange={set('minutes')} />
        </label>
        <label>
          Inside or outside
          <select value={fields.setting} onChange={set('setting')}>
            <option value="INT">Inside (INT)</option>
            <option value="EXT">Outside (EXT)</option>
          </select>
        </label>
        <label>
          Day or night
          <select value={fields.time} onChange={set('time')}>
            <option value="DAY">Day</option>
            <option value="NIGHT">Night</option>
          </select>
        </label>
      </div>
      <fieldset>
        <legend>Cast</legend>
        <div className="row">
          {known.map((name) => (
            <label key={name} className="scene-form__name">
              <input type="checkbox" checked={fields.cast.includes(name)} onChange={() => toggle(name)} />
              {name}
            </label>
          ))}
          <label>
            <span className="visually-hidden">New cast names, separated by commas</span>
            <input value={newNames} placeholder="New names, separated by commas" size={34} onChange={(e) => setNewNames(e.target.value)} />
          </label>
        </div>
      </fieldset>
      {problem && (
        <p className="scene-form__problem" role="alert">
          {problem}
        </p>
      )}
      <div className="row">
        <button type="submit" className="button button--primary" disabled={Boolean(busy)}>
          {saving ? 'Saving to Jira…' : before ? 'Save changes' : 'Add scene'}
        </button>
        <button type="button" className="button" disabled={saving} onClick={onClose}>
          Cancel
        </button>
        <span className="hint">{before ? 'This changes the Jira issue.' : 'This creates a Jira issue in this space.'}</span>
      </div>
    </form>
  );
}
