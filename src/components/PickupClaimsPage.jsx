import Badge from './Badge';
import usePickupClaims from '../hooks/usePickupClaims';
import { useAuth } from '../context/AuthContext';

const STATUS_KIND = {
  reserved: 'pending',
  claimed: 'progress',
  'picked up': 'fulfilled',
  'picked_up': 'fulfilled',
  released: 'pending',
};

function displayStatus(record, claim) {
  if (record.status === 'Picked Up' || record.status === 'PICKED_UP') {
    return 'Picked Up';
  }
  if (claim) return claim.status;
  return record.status;
}

function formatTimestamp(value) {
  if (!value) return '—';
  const time = Date.parse(value);
  return Number.isNaN(time) ? value : new Date(time).toLocaleString();
}

function formatClaimOwner(volunteerId, currentSub) {
  if (!volunteerId) return '—';
  if (currentSub && volunteerId === currentSub) return 'You';
  return volunteerId.length > 12 ? `${volunteerId.slice(0, 8)}…` : volunteerId;
}

export default function PickupClaimsPage() {
  const { user } = useAuth();
  const {
    records,
    claims,
    isLoading,
    error,
    actionMessage,
    actionError,
    isActing,
    claim,
    release,
    refresh,
  } = usePickupClaims();

  const currentSub = user?.sub ?? null;

  const claimByAllocation = new Map(
    claims.map((entry) => [entry.allocationId, entry]),
  );

  const canAct = Boolean(currentSub) && !isActing && !isLoading && !error;

  const handleClaim = async (allocationId) => {
    await claim(allocationId);
  };

  const handleRelease = async (allocationId) => {
    await release(allocationId);
  };

  return (
    <>
      <header className="wa-hero">
        <div>
          <h1 className="wa-hero__title">Volunteer Pickups</h1>
          <p className="wa-hero__subtitle">
            Committed WinterAid deliveries ready for volunteer pickup. Claims are
            tied to your authenticated account — only the claiming volunteer can
            release a bundle back for someone else to take.
          </p>
        </div>
        <span className="wa-hero__badge">
          <span className="wa-hero__pulse" aria-hidden="true" />
          Live operations
        </span>
      </header>

      {isLoading && (
        <p className="wa-status wa-status--loading" role="status">
          Loading pickup claims from the WinterAid backend…
        </p>
      )}

      {!isLoading && error && (
        <p className="wa-status wa-status--fallback" role="alert">
          Pickups could not be loaded: {error}
        </p>
      )}

      {!isLoading && error && (
        <div className="wa-panel wa-form-panel">
          <div className="wa-form__actions">
            <button className="wa-btn" type="button" onClick={refresh}>
              Retry Loading Pickups
            </button>
          </div>
        </div>
      )}

      {!isLoading && !error && (
        <p className="wa-status wa-status--live" role="status">
          Signed in as{' '}
          <strong>{user?.name || user?.email || 'Authenticated volunteer'}</strong>
          . Showing live delivery and claim data from the WinterAid AWS backend.
        </p>
      )}

      {actionMessage && (
        <p className="wa-status wa-status--live" role="status">
          {actionMessage}
        </p>
      )}
      {actionError && (
        <p className="wa-status wa-status--fallback" role="alert">
          Pickup action failed: {actionError}
        </p>
      )}

      {!isLoading && !error && (
        <div className="wa-panel">
          <header className="wa-panel__head">
            <div>
              <h2 className="wa-panel__title">Delivery Bundles</h2>
              <p className="wa-panel__subtitle">
                Claimed bundles are held for their volunteer until released
              </p>
            </div>
            <span className="wa-panel__meta">
              {records.length} bundle{records.length === 1 ? '' : 's'}
            </span>
          </header>

          <div className="wa-table-wrap">
            <table className="wa-table">
              <thead>
                <tr>
                  <th>Shelter ID</th>
                  <th>Center ID</th>
                  <th>Resource Type</th>
                  <th className="wa-num">Quantity</th>
                  <th>Status</th>
                  <th>Claimed By</th>
                  <th>Claimed At</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {records.map((record) => {
                  const claimEntry = claimByAllocation.get(record.allocationId);
                  const isClaimed = Boolean(
                    claimEntry && claimEntry.status === 'Claimed',
                  );
                  // Ownership strictly uses Cognito sub — never email.
                  const isOwner = Boolean(
                    isClaimed && currentSub && claimEntry.volunteerId === currentSub,
                  );
                  const statusText = displayStatus(record, claimEntry);
                  return (
                    <tr key={record.allocationId}>
                      <td className="wa-mono">{record.shelterId}</td>
                      <td className="wa-mono">{record.centerId}</td>
                      <td>{record.resourceType}</td>
                      <td className="wa-num">{record.quantity.toLocaleString()}</td>
                      <td>
                        <Badge
                          text={statusText}
                          kind={STATUS_KIND[statusText.toLowerCase()] ?? 'pending'}
                        />
                      </td>
                      <td
                        className="wa-mono"
                        title={claimEntry?.volunteerId ?? undefined}
                      >
                        {formatClaimOwner(claimEntry?.volunteerId, currentSub)}
                      </td>
                      <td>{formatTimestamp(claimEntry?.claimedAt)}</td>
                      <td>
                        {isClaimed ? (
                          isOwner ? (
                            <button
                              className="wa-btn"
                              type="button"
                              disabled={!canAct}
                              onClick={() => handleRelease(record.allocationId)}
                            >
                              Release
                            </button>
                          ) : (
                            <button
                              className="wa-btn wa-btn--secondary"
                              type="button"
                              disabled
                              title="Only the volunteer who claimed this bundle can release it."
                            >
                              Claimed
                            </button>
                          )
                        ) : (
                          <button
                            className="wa-btn"
                            type="button"
                            disabled={!canAct || record.status === 'Picked Up'}
                            onClick={() => handleClaim(record.allocationId)}
                          >
                            Claim
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
