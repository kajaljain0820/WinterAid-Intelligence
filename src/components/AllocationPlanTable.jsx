import Badge from './Badge';

// Lookup keys are normalized to lowercase so any allocation status value the
// backend emits resolves to an existing badge style, with a safe fallback.

const STATUS_KIND = {
  fulfilled: 'fulfilled',
  partial: 'progress',
  allocated: 'progress',
  'in progress': 'progress',
  pending: 'pending',
  open: 'pending',
  unfulfilled: 'critical',
};

export default function AllocationPlanTable({ allocations }) {
  return (
    <div className="wa-panel">
      <header className="wa-panel__head">
        <div>
          <h2 className="wa-panel__title">Allocation Plan</h2>
          <p className="wa-panel__subtitle">
            FairShare engine output. Nothing has been committed to the backend.
          </p>
        </div>
        <span className="wa-panel__meta">
          {allocations.length} allocation{allocations.length === 1 ? '' : 's'}
        </span>
      </header>

      <div className="wa-table-wrap">
        <table className="wa-table">
          <thead>
            <tr>
              <th>Request ID</th>
              <th>Shelter ID</th>
              <th>Resource Type</th>
              <th className="wa-num">Priority Score</th>
              <th className="wa-num">Requested</th>
              <th className="wa-num">Allocated</th>
              <th className="wa-num">Unfulfilled</th>
              <th>Status</th>
              <th>Assigned Centers</th>
            </tr>
          </thead>
          <tbody>
            {allocations.map((row) => (
              <tr key={row.requestId}>
                <td className="wa-mono">{row.requestId}</td>
                <td className="wa-mono">{row.shelterId}</td>
                <td>{row.resourceType}</td>
                <td className="wa-num">{row.priorityScore.toFixed(2)}</td>
                <td className="wa-num">{row.requested.toLocaleString()}</td>
                <td className="wa-num">{row.allocated.toLocaleString()}</td>
                <td className="wa-num">{row.unfulfilled.toLocaleString()}</td>
                <td>
                  <Badge
                    text={row.status}
                    kind={STATUS_KIND[row.status.toLowerCase()] ?? 'pending'}
                  />
                </td>
                <td>
                  <span className="wa-chip-row">
                    {row.assignedCenters.length === 0 && (
                      <span className="wa-panel__meta">None</span>
                    )}
                    {row.assignedCenters.map((center) => (
                      <span
                        key={`${row.requestId}-${center.centerId}`}
                        className="wa-panel__meta"
                      >
                        {center.centerId} · {center.quantity.toLocaleString()}
                      </span>
                    ))}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
