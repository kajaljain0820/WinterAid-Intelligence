import { useCallback } from 'react';
import Badge from './Badge';
import StatsGrid from './StatsGrid';
import useAllocationHistory from '../hooks/useAllocationHistory';

const STATUS_KIND = {
  committed: 'fulfilled',
  reserved: 'progress',
  fulfilled: 'fulfilled',
  allocated: 'progress',
  'picked up': 'progress',
  'in transit': 'progress',
  delivered: 'fulfilled',
  partial: 'progress',
  pending: 'pending',
  failed: 'critical',
  rejected: 'critical',
};

function formatTimestamp(value) {
  if (!value) return '—';
  const time = Date.parse(value);
  return Number.isNaN(time) ? value : new Date(time).toLocaleString();
}

function HistoryTable({ records }) {
  return (
    <div className="wa-panel">
      <header className="wa-panel__head">
        <div>
          <h2 className="wa-panel__title">Allocation History</h2>
          <p className="wa-panel__subtitle">
            Committed allocation records from the WinterAid backend
          </p>
        </div>
        <span className="wa-panel__meta">
          {records.length} record{records.length === 1 ? '' : 's'}
        </span>
      </header>

      <div className="wa-table-wrap">
        <table className="wa-table">
          <thead>
            <tr>
              <th>Shelter ID</th>
              <th>Request ID</th>
              <th>Resource Type</th>
              <th>Center ID</th>
              <th className="wa-num">Quantity</th>
              <th className="wa-num">Priority Score</th>
              <th>Status</th>
              <th>Allocation Date/Time</th>
            </tr>
          </thead>
          <tbody>
            {records.map((row) => (
              <tr key={row.allocationId ?? `${row.requestId}-${row.centerId}`}>
                <td className="wa-mono">{row.shelterId}</td>
                <td className="wa-mono">{row.requestId}</td>
                <td>{row.resourceType}</td>
                <td className="wa-mono">{row.centerId}</td>
                <td className="wa-num">{row.quantity.toLocaleString()}</td>
                <td className="wa-num">{row.priorityScore.toFixed(2)}</td>
                <td>
                  <Badge
                    text={row.status}
                    kind={STATUS_KIND[row.status.toLowerCase()] ?? 'pending'}
                  />
                </td>
                <td>{formatTimestamp(row.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function AllocationHistoryPage() {
  const { records, summary, isLoading, error, refresh } = useAllocationHistory();

  const retry = useCallback(() => refresh(), [refresh]);

  return (
    <>
      <header className="wa-hero">
        <div>
          <h1 className="wa-hero__title">Allocation History</h1>
          <p className="wa-hero__subtitle">
            Every committed FairShare allocation, with the shelter served, the
            resource center that supplied it, and the priority score that ranked
            the original request.
          </p>
        </div>
        <span className="wa-hero__badge">
          <span className="wa-hero__pulse" aria-hidden="true" />
          Live operations
        </span>
      </header>

      {isLoading && (
        <p className="wa-status wa-status--loading" role="status">
          Loading allocation history from the WinterAid backend…
        </p>
      )}

      {!isLoading && error && (
        <p className="wa-status wa-status--fallback" role="alert">
          Allocation history could not be loaded: {error}
        </p>
      )}

      {!isLoading && error && (
        <div className="wa-panel wa-form-panel">
          <div className="wa-form__actions">
            <button className="wa-btn" type="button" onClick={retry}>
              Retry Loading History
            </button>
          </div>
        </div>
      )}

      {!isLoading && !error && (
        <p className="wa-status wa-status--live" role="status">
          Showing live allocation history from the WinterAid AWS backend.
        </p>
      )}

      {!isLoading && !error && summary.length > 0 && (
        <StatsGrid stats={summary} />
      )}

      {!isLoading && !error && records.length > 0 && (
        <HistoryTable records={records} />
      )}

      {!isLoading && !error && records.length === 0 && (
        <div className="wa-panel">
          <header className="wa-panel__head">
            <div>
              <h2 className="wa-panel__title">Allocation History</h2>
              <p className="wa-panel__subtitle">
                No allocation records have been committed yet
              </p>
            </div>
          </header>
          <p className="wa-placeholder__note">
            Commit a FairShare allocation plan to create the first history
            record.
          </p>
        </div>
      )}
    </>
  );
}
