import { Fragment, useState } from 'react';
import Badge from './Badge';
import usePickupClaims from '../hooks/usePickupClaims';
import { useAuth } from '../context/AuthContext';

const MAX_RECIPIENT_NAME_LENGTH = 120;
const MAX_DELIVERY_NOTE_LENGTH = 500;

const STATUS_KIND = {
  reserved: 'pending',
  claimed: 'progress',
  'picked up': 'progress',
  'picked_up': 'progress',
  'in transit': 'progress',
  'in_transit': 'progress',
  delivered: 'fulfilled',
  released: 'pending',
};

function normalizeStatusKey(value) {
  return String(value ?? '').toLowerCase().replace(/_/g, ' ').trim();
}

function displayStatus(record, claim) {
  const claimKey = normalizeStatusKey(claim?.status);
  const recordKey = normalizeStatusKey(record?.status);

  if (claimKey === 'delivered' || recordKey === 'delivered') return 'Delivered';
  if (claimKey === 'in transit' || recordKey === 'in transit') return 'In Transit';
  if (recordKey === 'picked up') return 'Picked Up';
  if (claim?.status) return claim.status;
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

function DeliveryProofDetails({ claimEntry }) {
  if (!claimEntry) return '—';
  const items = [];
  if (claimEntry.inTransitAt) {
    items.push(`Transit: ${formatTimestamp(claimEntry.inTransitAt)}`);
  }
  if (claimEntry.deliveredAt) {
    items.push(`Delivered: ${formatTimestamp(claimEntry.deliveredAt)}`);
  }
  if (claimEntry.recipientName) {
    items.push(`Recipient: ${claimEntry.recipientName}`);
  }
  if (claimEntry.deliveryNote) {
    items.push(`Note: ${claimEntry.deliveryNote}`);
  }

  if (items.length === 0) return '—';

  return (
    <div className="wa-proof-details">
      {items.map((line) => (
        <span key={line} className="wa-subtext">
          {line}
        </span>
      ))}
    </div>
  );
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
    startTransit,
    markDelivered,
    refresh,
  } = usePickupClaims();

  const [activeDeliveryId, setActiveDeliveryId] = useState(null);
  const [recipientName, setRecipientName] = useState('');
  const [deliveryNote, setDeliveryNote] = useState('');
  const [formError, setFormError] = useState(null);

  const currentSub = user?.sub ?? null;

  const claimByAllocation = new Map(
    claims.map((entry) => [entry.allocationId, entry]),
  );

  const canAct = Boolean(currentSub) && !isActing && !isLoading && !error;

  const openDeliveryForm = (allocationId) => {
    setActiveDeliveryId(allocationId);
    setRecipientName('');
    setDeliveryNote('');
    setFormError(null);
  };

  const closeDeliveryForm = () => {
    setActiveDeliveryId(null);
    setRecipientName('');
    setDeliveryNote('');
    setFormError(null);
  };

  const handleConfirmDelivery = async (event, allocationId) => {
    event.preventDefault();
    const trimmedRecipient = recipientName.trim();
    const trimmedNote = deliveryNote.trim();

    if (trimmedRecipient.length > MAX_RECIPIENT_NAME_LENGTH) {
      setFormError(
        `Recipient name must be at most ${MAX_RECIPIENT_NAME_LENGTH} characters.`,
      );
      return;
    }
    if (trimmedNote.length > MAX_DELIVERY_NOTE_LENGTH) {
      setFormError(
        `Delivery note must be at most ${MAX_DELIVERY_NOTE_LENGTH} characters.`,
      );
      return;
    }

    setFormError(null);
    const ok = await markDelivered({
      allocationId,
      recipientName: trimmedRecipient,
      deliveryNote: trimmedNote,
    });
    if (ok) {
      closeDeliveryForm();
    }
  };

  return (
    <>
      <header className="wa-hero">
        <div>
          <h1 className="wa-hero__title">Volunteer Pickups</h1>
          <p className="wa-hero__subtitle">
            Track committed WinterAid deliveries from pickup through delivery.
            Claims are tied to your authenticated account — only the claiming
            volunteer can release, start transit, or confirm delivery.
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
                Allocated → Claimed / Picked Up → In Transit → Delivered
              </p>
            </div>
            <div className="wa-action-group">
              <span className="wa-panel__meta">
                {records.length} bundle{records.length === 1 ? '' : 's'}
              </span>
              <button
                className="wa-btn wa-btn--secondary"
                type="button"
                disabled={isLoading || isActing}
                onClick={refresh}
              >
                Refresh
              </button>
            </div>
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
                  <th>Lifecycle &amp; Proof</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {records.map((record) => {
                  const claimEntry = claimByAllocation.get(record.allocationId);
                  const claimStatusKey = normalizeStatusKey(claimEntry?.status);
                  const recordStatusKey = normalizeStatusKey(record.status);
                  const statusText = displayStatus(record, claimEntry);

                  const isDelivered =
                    claimStatusKey === 'delivered' || recordStatusKey === 'delivered';
                  const isInTransit =
                    !isDelivered &&
                    (claimStatusKey === 'in transit' ||
                      recordStatusKey === 'in transit');
                  const isClaimed =
                    !isDelivered && !isInTransit && claimStatusKey === 'claimed';

                  // Ownership strictly uses Cognito sub — never email.
                  const isOwner = Boolean(
                    currentSub &&
                      claimEntry?.volunteerId &&
                      claimEntry.volunteerId === currentSub,
                  );

                  const canClaim =
                    !isDelivered &&
                    !isInTransit &&
                    !isClaimed &&
                    recordStatusKey === 'reserved';

                  const showingDeliveryForm =
                    activeDeliveryId === record.allocationId &&
                    isInTransit &&
                    isOwner;

                  return (
                    <Fragment key={record.allocationId}>
                      <tr>
                        <td className="wa-mono">{record.shelterId}</td>
                        <td className="wa-mono">{record.centerId}</td>
                        <td>{record.resourceType}</td>
                        <td className="wa-num">{record.quantity.toLocaleString()}</td>
                        <td>
                          <Badge
                            text={statusText}
                            kind={STATUS_KIND[normalizeStatusKey(statusText)] ?? 'pending'}
                          />
                        </td>
                        <td
                          className="wa-mono"
                          title={claimEntry?.volunteerId ?? undefined}
                        >
                          {formatClaimOwner(claimEntry?.volunteerId, currentSub)}
                        </td>
                        <td>
                          <DeliveryProofDetails claimEntry={claimEntry} />
                        </td>
                        <td>
                          <div className="wa-action-group">
                            {isDelivered && (
                              <button
                                className="wa-btn wa-btn--secondary"
                                type="button"
                                disabled
                              >
                                Delivered
                              </button>
                            )}

                            {isInTransit && isOwner && (
                              <button
                                className="wa-btn"
                                type="button"
                                disabled={!canAct}
                                aria-expanded={showingDeliveryForm}
                                onClick={() =>
                                  showingDeliveryForm
                                    ? closeDeliveryForm()
                                    : openDeliveryForm(record.allocationId)
                                }
                              >
                                {showingDeliveryForm ? 'Cancel' : 'Mark Delivered'}
                              </button>
                            )}

                            {isInTransit && !isOwner && (
                              <button
                                className="wa-btn wa-btn--secondary"
                                type="button"
                                disabled
                                title="Only the volunteer delivering this bundle can confirm delivery."
                              >
                                In Transit
                              </button>
                            )}

                            {isClaimed && isOwner && (
                              <>
                                <button
                                  className="wa-btn"
                                  type="button"
                                  disabled={!canAct}
                                  onClick={() => startTransit(record.allocationId)}
                                >
                                  Start Transit
                                </button>
                                <button
                                  className="wa-btn wa-btn--secondary"
                                  type="button"
                                  disabled={!canAct}
                                  onClick={() => release(record.allocationId)}
                                >
                                  Release
                                </button>
                              </>
                            )}

                            {isClaimed && !isOwner && (
                              <button
                                className="wa-btn wa-btn--secondary"
                                type="button"
                                disabled
                                title="Only the volunteer who claimed this bundle can manage it."
                              >
                                Claimed
                              </button>
                            )}

                            {!isDelivered && !isInTransit && !isClaimed && (
                              <button
                                className="wa-btn"
                                type="button"
                                disabled={!canAct || !canClaim}
                                onClick={() => claim(record.allocationId)}
                              >
                                Claim
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>

                      {showingDeliveryForm && (
                        <tr className="wa-delivery-row">
                          <td colSpan="8">
                            <form
                              className="wa-form wa-delivery-form"
                              onSubmit={(event) =>
                                handleConfirmDelivery(event, record.allocationId)
                              }
                            >
                              <label className="wa-form__field">
                                <span className="wa-form__label">
                                  Recipient name (optional, max {MAX_RECIPIENT_NAME_LENGTH})
                                </span>
                                <input
                                  className="wa-form__input"
                                  type="text"
                                  maxLength={MAX_RECIPIENT_NAME_LENGTH}
                                  value={recipientName}
                                  onChange={(event) => setRecipientName(event.target.value)}
                                  placeholder="Shelter warden or contact"
                                  disabled={isActing}
                                />
                              </label>

                              <label className="wa-form__field">
                                <span className="wa-form__label">
                                  Delivery note (optional, max {MAX_DELIVERY_NOTE_LENGTH})
                                </span>
                                <input
                                  className="wa-form__input"
                                  type="text"
                                  maxLength={MAX_DELIVERY_NOTE_LENGTH}
                                  value={deliveryNote}
                                  onChange={(event) => setDeliveryNote(event.target.value)}
                                  placeholder="Handed over at main gate"
                                  disabled={isActing}
                                />
                              </label>

                              {formError && (
                                <p className="wa-form__error wa-delivery-form__error" role="alert">
                                  {formError}
                                </p>
                              )}

                              <div className="wa-form__actions">
                                <button
                                  className="wa-btn"
                                  type="submit"
                                  disabled={isActing}
                                >
                                  {isActing ? 'Saving…' : 'Confirm Delivery'}
                                </button>
                                <button
                                  className="wa-btn wa-btn--secondary"
                                  type="button"
                                  disabled={isActing}
                                  onClick={closeDeliveryForm}
                                >
                                  Cancel
                                </button>
                              </div>
                            </form>
                          </td>
                        </tr>
                      )}
                    </Fragment>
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
