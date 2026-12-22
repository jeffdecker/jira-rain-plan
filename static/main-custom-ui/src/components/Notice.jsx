import React, { useEffect, useRef } from 'react';

/** The result of the last action: a confirmation, or what went wrong and what to do next. */
export default function Notice({ notice, busy, onApprove, onReload, onPlanAgain, onDismiss }) {
  const box = useRef(null);
  // Move focus here, because the button that was pressed has usually disappeared. Not for a
  // background update: the user may be typing in Rovo chat.
  useEffect(() => {
    if (!notice.background) box.current?.focus();
  }, [notice]);

  const action = (label, onClick, primary = true) => (
    <button type="button" className={`button${primary ? ' button--primary' : ''}`} disabled={Boolean(busy)} onClick={onClick}>
      {busy && primary ? 'Working…' : label}
    </button>
  );
  const retry = () => action('Retry', () => onApprove(notice.planId));

  // A retry that fails keeps showing which issues were already updated.
  const partial = notice.kind === 'partial' ? notice : notice.previous;

  // One entry per kind of notice: its tone, words and buttons.
  const content = {
    success: () => ({ tone: 'good', title: notice.message }),
    updated: () => ({ tone: 'good', title: 'The board was updated', text: notice.message }),
    approved: () => ({
      tone: 'good',
      title: 'Approved. Jira is updated.',
      text: `New shoot days saved for ${notice.updated.join(', ')}. The board below shows the current schedule.`,
    }),
    partial: () => ({ tone: 'warn', title: 'Some scenes were not updated', buttons: retry() }),
    failed: () => ({ tone: 'bad', title: 'The plan could not be applied', text: notice.message, buttons: retry() }),
    error: () => ({ tone: 'bad', title: 'That did not work', text: notice.message }),
    changed: () => ({
      tone: 'warn',
      title: 'The schedule changed in the meantime',
      text: `${notice.message} Reload the board to see the latest schedule and get a new plan.`,
      buttons: action('Reload board', onReload),
    }),
    expired: () => ({
      tone: 'warn',
      title: 'This plan can no longer be used',
      text: notice.message,
      buttons: action('Make a new plan', onPlanAgain),
    }),
    unknown: () => ({
      tone: 'bad',
      title: 'We could not confirm the update',
      text: `${notice.message} Some scenes may already be updated. Reload the board to check.`,
      buttons: (
        <>
          {action('Reload board', onReload)}
          {action('Retry', () => onApprove(notice.planId), false)}
        </>
      ),
    }),
  }[notice.kind]();

  return (
    <div className={`panel notice notice--${content.tone}`} ref={box} tabIndex={-1} role={content.tone === 'good' ? 'status' : 'alert'}>
      <div>
        <h2>{content.title}</h2>
        {content.text && <p>{content.text}</p>}
        {partial && (
          <>
            <p>
              <strong>Updated:</strong> {partial.updated.join(', ') || 'none'}
            </p>
            <p>
              <strong>Not updated:</strong> {partial.failed.join(', ')}
            </p>
          </>
        )}
      </div>
      <div className="row">
        {content.buttons}
        <button type="button" className="button button--quiet" disabled={Boolean(busy)} onClick={onDismiss}>
          Dismiss
        </button>
      </div>
    </div>
  );
}
