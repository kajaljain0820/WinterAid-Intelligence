import { useState } from 'react';
import StatsGrid from './StatsGrid';
import AllocationPlanTable from './AllocationPlanTable';
import useFairShareAllocation from '../hooks/useFairShareAllocation';

function CommitPanel({
  canCommit,
  commitScope,
  isCommitting,
  committed,
  commitMessage,
  commitError,
  commitPlan,
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);

  const handleConfirm = async () => {
    setConfirmOpen(false);
    await commitPlan();
  };

  const commitButtonTitle = committed
    ? 'This plan has already been committed.'
    : canCommit
      ? 'Commit this allocation plan to the WinterAid backend.'
      : 'Enable requires a plan where every allocation is fully fulfilled.';

  return (
    <div className="wa-panel wa-form-panel">
      <header className="wa-panel__head">
        <div>
          <h2 className="wa-panel__title">Commit Step</h2>
          <p className="wa-panel__subtitle">
            Reserve inventory, update shelter request statuses, and record
            allocation history
          </p>
        </div>
        <span className="wa-panel__meta">
          {committed
            ? 'Committed'
            : canCommit
              ? 'Ready'
              : 'Commit unavailable'}
        </span>
      </header>

      {commitMessage && (
        <p className="wa-status wa-status--live" role="status">
          {commitMessage} Committed {commitScope.requests} request
          {commitScope.requests === 1 ? '' : 's'} and reserved{' '}
          {commitScope.units.toLocaleString()} unit
          {commitScope.units === 1 ? '' : 's'}.
        </p>
      )}

      {commitError && (
        <p className="wa-status wa-status--fallback" role="alert">
          Commit failed. Inventory was not reserved unless the message above
          states otherwise: {commitError}
        </p>
      )}

      {confirmOpen && (
        <div className="wa-form">
          <p className="wa-form__label">
            Confirm the transactional commit of this FairShare plan: it will
            reserve {commitScope.units.toLocaleString()} unit
            {commitScope.units === 1 ? '' : 's'} across{' '}
            {commitScope.requests} shelter request
            {commitScope.requests === 1 ? '' : 's'} via DynamoDB transactions.
          </p>
          <div className="wa-form__actions">
            <button
              className="wa-btn"
              type="button"
              onClick={handleConfirm}
              disabled={isCommitting}
            >
              {isCommitting ? 'Committing…' : 'Confirm Commit'}
            </button>
            <button
              className="wa-btn"
              type="button"
              onClick={() => setConfirmOpen(false)}
              disabled={isCommitting}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {!confirmOpen && (
        <div className="wa-form__actions">
          <button
            className="wa-btn"
            type="button"
            onClick={() => setConfirmOpen(true)}
            disabled={!canCommit || isCommitting}
            title={commitButtonTitle}
          >
            {committed
              ? 'Plan Already Committed'
              : isCommitting
                ? 'Committing…'
                : 'Commit Allocations'}
          </button>
          {commitError && (
            <button
              className="wa-btn"
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={isCommitting}
            >
              Retry Commit
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function FairShareAllocationPage() {
  const {
    plan,
    summary,
    isLoading,
    error,
    rerunPlan,
    canCommit,
    commitScope,
    isCommitting,
    committed,
    commitMessage,
    commitError,
    commitPlan,
  } = useFairShareAllocation();

  const hasPlan = plan.allocations.length > 0;

  return (
    <>
      <header className="wa-hero">
        <div>
          <h1 className="wa-hero__title">FairShare Allocation</h1>
          <p className="wa-hero__subtitle">
            The FairShare engine ranks open shelter requests by weighted priority
            score and distributes available inventory across resource centers.
            Generated plans are shown here for review before any commitment.
          </p>
        </div>
        <span className="wa-hero__badge">
          <span className="wa-hero__pulse" aria-hidden="true" />
          Live operations
        </span>
      </header>

      {isLoading && (
        <p className="wa-status wa-status--loading" role="status">
          Generating FairShare allocation plan from the WinterAid backend…
        </p>
      )}

      {!isLoading && error && (
        <p className="wa-status wa-status--fallback" role="alert">
          Allocation plan could not be generated: {error}
        </p>
      )}

      {!isLoading && error && (
        <div className="wa-panel wa-form-panel">
          <div className="wa-form__actions">
            <button className="wa-btn" type="button" onClick={rerunPlan}>
              Retry FairShare Engine
            </button>
          </div>
        </div>
      )}

      {!isLoading && !error && (
        <p className="wa-status wa-status--live" role="status">
          {plan.message ?? 'Allocation plan generated.'}
        </p>
      )}

      {!isLoading && !error && summary.length > 0 && (
        <StatsGrid stats={summary} />
      )}

      {!isLoading && !error && (
        <>
          {hasPlan ? (
            <AllocationPlanTable allocations={plan.allocations} />
          ) : (
            <div className="wa-panel">
              <header className="wa-panel__head">
                <div>
                  <h2 className="wa-panel__title">Allocation Plan</h2>
                  <p className="wa-panel__subtitle">
                    No allocations were returned by the engine
                  </p>
                </div>
              </header>
              <p className="wa-placeholder__note">
                This usually means there are no OPEN shelter requests to rank, or
                no available inventory to allocate. Create an open request, then
                rerun the engine.
              </p>
            </div>
          )}

          <CommitPanel
            canCommit={canCommit}
            commitScope={commitScope}
            isCommitting={isCommitting}
            committed={committed}
            commitMessage={commitMessage}
            commitError={commitError}
            commitPlan={commitPlan}
          />

          <div className="wa-form__actions">
            <button
              className="wa-btn"
              type="button"
              onClick={rerunPlan}
              disabled={isCommitting}
            >
              Rerun FairShare Engine
            </button>
          </div>
        </>
      )}
    </>
  );
}
