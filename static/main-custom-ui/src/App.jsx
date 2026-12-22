import React from 'react';
import { formatDay } from '../../../src/shared/dates.js';
import AskAgent from './components/AskAgent.jsx';
import DayColumn from './components/DayColumn.jsx';
import DisruptionControls from './components/DisruptionControls.jsx';
import Notice from './components/Notice.jsx';
import ProposalPanel from './components/ProposalPanel.jsx';
import ResetSample from './components/ResetSample.jsx';
import { buildColumns, count } from './lib/plan.js';
import { useBoard } from './useBoard.js';

const LEGEND = [
  ['int-day', 'INT DAY', 'inside, day'],
  ['ext-day', 'EXT DAY', 'outside, day'],
  ['int-night', 'INT NIGHT', 'inside, night'],
  ['ext-night', 'EXT NIGHT', 'outside, night'],
];

/** The Rain Plan page: the week as a stripboard, the disruption and the proposed plan. */
export default function App() {
  const board = useBoard();
  const { schedule, loadError, disruption, plan, planError, planning, busy, notice } = board;

  const loadFailed = loadError && (
    <div className="panel notice notice--bad" role="alert">
      <div>
        <h2>The schedule could not be loaded</h2>
        <p>{loadError}</p>
      </div>
      <button type="button" className="button button--primary" disabled={Boolean(busy)} onClick={board.reload}>
        Try again
      </button>
    </div>
  );

  if (!schedule) {
    return (
      <main className="page">
        <h1>Rain Plan</h1>
        {loadFailed || (
          <p className="loading" role="status">
            <span className="spinner" aria-hidden="true" /> Loading the shoot schedule…
          </p>
        )}
      </main>
    );
  }

  const hasScenes = schedule.scenes.length > 0;
  const columns = buildColumns(schedule, plan);
  const proposed = Boolean(plan?.moves.length || plan?.unscheduled.length);

  return (
    <main className="page">
      <header className="page__header">
        <div>
          <h1>Rain Plan</h1>
          {hasScenes && (
            <p>
              Shoot days {formatDay(schedule.days[0])} to {formatDay(schedule.days[schedule.days.length - 1])} ·{' '}
              {count(schedule.scenes.length, 'scene')}
            </p>
          )}
        </div>
        {hasScenes && (
          <div className="page__actions">
            <AskAgent />
            <ResetSample busy={busy} onReset={() => board.loadSample(true)} />
          </div>
        )}
      </header>

      {loadFailed}
      {notice && (
        <Notice
          notice={notice}
          busy={busy}
          onApprove={board.approve}
          onReload={board.reload}
          onPlanAgain={board.planAgain}
          onDismiss={board.dismiss}
        />
      )}

      {!hasScenes ? (
        <section className="panel empty">
          <h2>No scenes yet</h2>
          <p>
            Load the sample shoot, “Coffee Run”, to try Rain Plan. It adds 14 fictional scenes to this project as Jira issues, scheduled Monday to
            Friday of the coming week.
          </p>
          <button type="button" className="button button--primary" disabled={Boolean(busy)} onClick={() => board.loadSample(false)}>
            {busy === 'sample' ? 'Loading sample shoot…' : 'Load sample shoot'}
          </button>
        </section>
      ) : (
        <>
          <DisruptionControls
            schedule={schedule}
            disruption={disruption}
            disabled={Boolean(busy)}
            onToggleRain={board.toggleRain}
            onAddCastOut={board.addCastOut}
            onRemoveCastOut={board.removeCastOut}
            onRemoveExtraWeek={() => board.setExtraWeek(false)}
            onClear={board.discard}
          />

          {planning && (
            <p className="panel loading" role="status">
              <span className="spinner" aria-hidden="true" /> Working out a plan…
            </p>
          )}
          {planError && (
            <div className="panel notice notice--bad" role="alert">
              <div>
                <h2>No plan yet</h2>
                <p>{planError}</p>
              </div>
              <div className="row">
                <button type="button" className="button button--primary" onClick={board.planAgain}>
                  Try again
                </button>
                <button type="button" className="button" onClick={board.discard}>
                  Discard
                </button>
              </div>
            </div>
          )}
          {plan && (
            <ProposalPanel
              schedule={schedule}
              plan={plan}
              busy={busy}
              onApprove={board.approve}
              onDiscard={board.discard}
              onAddWeek={() => board.setExtraWeek(true)}
            />
          )}

          <div className="board-head">
            <h2>{proposed ? 'Proposed schedule (not saved)' : 'Current schedule'}</h2>
            <ul className="legend" aria-label="Strip colors">
              {LEGEND.map(([type, code, words]) => (
                <li key={type}>
                  <span className={`legend__swatch strip--${type}`} aria-hidden="true" />
                  <strong>{code}</strong> {words}
                </li>
              ))}
            </ul>
          </div>
          <div className={`board${proposed ? ' board--proposed' : ''}`}>
            {columns.map((column) => (
              <DayColumn
                key={column.date}
                column={column}
                rained={disruption.rainDates.includes(column.date)}
                castOut={disruption.castOut.filter((c) => c.date === column.date).map((c) => c.name)}
              />
            ))}
          </div>
        </>
      )}
    </main>
  );
}
