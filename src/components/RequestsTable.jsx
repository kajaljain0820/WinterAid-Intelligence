import Badge from './Badge';

// Lookup keys are normalized to lowercase so both live API values
// (CRITICAL / OPEN / ALLOCATED) and the legacy sample statuses resolve.

const URGENCY_KIND = {
  critical: 'critical',
  high: 'high',
  medium: 'medium',
  low: 'low',
};

const STATUS_KIND = {
  open: 'pending',
  pending: 'pending',
  approved: 'approved',
  allocated: 'progress',
  'in progress': 'progress',
  fulfilled: 'fulfilled',
};

// Panel copy is prop-driven so the Overview keeps its wording while the
// Shelter Requests page can supply its own.

export default function RequestsTable({
  requests,
  title = 'Recent Shelter Requests',
  subtitle = 'Latest resource requests submitted by partner shelters',
  metaLabel = 'requests',
}) {
  return (
    <div className="wa-panel">
      <header className="wa-panel__head">
        <div>
          <h2 className="wa-panel__title">{title}</h2>
          <p className="wa-panel__subtitle">{subtitle}</p>
        </div>
        <span className="wa-panel__meta">
          {requests.length} {metaLabel}
        </span>
      </header>

      <div className="wa-table-wrap">
        <table className="wa-table">
          <thead>
            <tr>
              <th>Shelter ID</th>
              <th>Resource Type</th>
              <th className="wa-num">Quantity</th>
              <th>Urgency</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {requests.map((request) => (
              <tr key={request.id}>
                <td className="wa-mono">{request.shelterId}</td>
                <td>{request.resourceType}</td>
                <td className="wa-num">{request.quantity.toLocaleString()}</td>
                <td>
                  <Badge
                    text={request.urgency}
                    kind={URGENCY_KIND[request.urgency.toLowerCase()] ?? 'medium'}
                  />
                </td>
                <td>
                  <Badge
                    text={request.status}
                    kind={STATUS_KIND[request.status.toLowerCase()] ?? 'pending'}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
