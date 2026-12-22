import React from 'react';
import { formatDay } from '../../../../src/shared/dates.js';
import { openIssue } from '../api/issue.js';
import { reasonSentence, sceneType } from '../lib/plan.js';

/** One scene. Its color follows its type, which is also printed as text. */
export default function Strip({ scene, onEdit }) {
  const { move } = scene;
  const type = `${scene.setting}-${scene.time}`.toLowerCase();

  return (
    <li className={`strip strip--${type}${move ? ' strip--moved' : ''}`}>
      <div className="strip__top">
        <span>Scene {scene.sceneNumber}</span>
        <span>{sceneType(scene)}</span>
      </div>
      <h3 className="strip__title">{scene.title}</h3>
      <p className="strip__detail">{scene.location}</p>
      <p className="strip__detail">
        <span className="visually-hidden">Cast: </span>
        {scene.cast.join(', ')}
      </p>
      <p className="strip__minutes">{scene.minutes} min</p>
      <div className="strip__actions">
        <button type="button" onClick={() => openIssue(scene.key)} aria-label={`Open scene ${scene.sceneNumber} in Jira, ${scene.key}`}>
          {scene.key}
        </button>
        {onEdit && (
          <button type="button" onClick={() => onEdit(scene)} aria-label={`Edit scene ${scene.sceneNumber}`}>
            Edit
          </button>
        )}
      </div>
      {move && (
        <div className="strip__move">
          <p className="strip__from">
            <span className="tag">Moved</span> from {formatDay(move.fromDate)}
          </p>
          <p>{move.reasonText || move.reasons.map(reasonSentence).join(' ')}</p>
        </div>
      )}
    </li>
  );
}
