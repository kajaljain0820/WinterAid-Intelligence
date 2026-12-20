import { useState } from 'react';
import Badge from './Badge';
import usePickupClaims from '../hooks/usePickupClaims';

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

export default function PickupClaimsPage() {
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

  const [volunteerId, setVolunteerId] = useState('');

  const claimByAllocation = new Map(
    claims.map((entry) => [entry.allocationId, entry]),
  );

  const canAct =
    volunteerId.trim().length > 0 && !isActing && !isLoading && !error;

  const handleClaim = async (allocationId) => {
    await claim(allocationId, volunteerId.trim().toUpperCase());
  };

  const handleRelease = async (allocationId) => {
    await release(allocationId, volunteerId.trim().toUpperCase());
  };

  return (
    <>
      <header className="wa-hero">
        <div>
          <h1 className="wa-hero__title">Volunteer Pickups</h1>
          <p className="wa-hero__subtitle">
            Committed WinterAid deliveries ready for volunteer pickup. Claiming a
            bundle reserves it for one volunteer; only that volunteer can
            release it back for someone else to take.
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
          Showing live delivery and claim data from the WinterAid AWS backend.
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

          <div className="wa-form">
            <label className="wa-form__field">
              <span className="wa-form__label">Your volunteer ID</span>
              <input
                className="wa-form__input wa-mono"
                type="text"
                value={volunteerId}
                onChange={(event) => setVolunteerId(event.target.value)}
                placeholder="VOL-1"
                autoComplete="off"
              />
            </label>
          </div>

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
                      <td className="wa-mono">
                        {claimEntry?.volunteerId ?? '—'}
                      </td>
                      <td>{formatTimestamp(claimEntry?.claimedAt)}</td>
                      <td>
                        {isClaimed ? (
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
