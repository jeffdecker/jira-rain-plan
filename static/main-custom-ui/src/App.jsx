import React, { useState } from 'react';
import { formatDay } from '../../../src/shared/dates.js';
import AskAgent from './components/AskAgent.jsx';
import DayColumn from './components/DayColumn.jsx';
import DisruptionControls from './components/DisruptionControls.jsx';
import Notice from './components/Notice.jsx';
import ProposalPanel from './components/ProposalPanel.jsx';
import ResetSample from './components/ResetSample.jsx';
import WeekNav from './components/WeekNav.jsx';
import { buildColumns, count, groupByWeek } from './lib/plan.js';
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
  // The Monday of the week on screen. Kept as a date, so that it survives weeks coming and going.
  const [monday, setMonday] = useState('');
  const { schedule, missing, loadError, disruption, plan, planError, planning, busy, notice } = board;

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
  const weeks = groupByWeek(buildColumns(schedule, plan));
  // Back to the first week if the chosen one is gone, for example after Discard or a reset.
  const weekIndex = Math.max(0, weeks.findIndex((week) => week.monday === monday));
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
            {schedule.scenes.some((scene) => !scene.own) && <ResetSample busy={busy} onReset={() => board.loadSample(true)} />}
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

      {missing > 0 && (
        <div className="panel notice notice--warn" role="status">
          <div>
            <h2>{count(missing, 'scene')} missing</h2>
            <p>
              The Jira issue was deleted, or you do not have permission to see it. New plans are paused until this is sorted out. If it was
              deleted, a project admin can take it out of the shoot.
            </p>
          </div>
          <button type="button" className="button" disabled={Boolean(busy)} onClick={board.removeMissing}>
            Take out of the shoot
          </button>
        </div>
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
          <p>
            Or plan your own shoot: open a ticket in this space, set its due date to the shoot day, and fill in “Scene details” on the right.
          </p>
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
            <div className="row">
              <h2>{proposed ? 'Proposed schedule (not saved)' : 'Current schedule'}</h2>
              <WeekNav weeks={weeks} index={weekIndex} onChange={setMonday} />
            </div>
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
            {weeks[weekIndex].columns.length === 0 && (
              <p className="board__empty">No shoot days in the week of {formatDay(weeks[weekIndex].monday)}.</p>
            )}
            {weeks[weekIndex].columns.map((column) => (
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
