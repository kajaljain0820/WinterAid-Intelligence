import { useCallback } from 'react';
import StatsGrid from './StatsGrid';
import useInventoryCenters from '../hooks/useInventoryCenters';

// One resource line per center card: total, reserved, and available counts
// plus a utilization bar computed as reserved / totalStock. Zero totalStock
// renders an empty bar with an explicit no-stock label instead of a divide.
function ResourceLine({ label, resource }) {
  const available = resource?.available ?? 0;
  const reserved = resource?.reserved ?? 0;
  const totalStock = resource?.totalStock ?? 0;
  const utilization =
    totalStock > 0 ? Math.round((reserved / totalStock) * 100) : null;

  return (
    <div className="wa-inventory-row">
      <div className="wa-inventory-row__labels">
        <span>{label}</span>
        <span className="wa-inventory-row__counts">
          <strong>{available.toLocaleString()}</strong> available
          <span className="wa-dot" aria-hidden="true">·</span>
          {reserved.toLocaleString()} reserved
          <span className="wa-dot" aria-hidden="true">·</span>
          {totalStock.toLocaleString()} total
        </span>
      </div>
      <div className="wa-inventory-row__labels">
        <span className="wa-inventory-row__counts">
          {utilization === null
            ? 'No stock reported'
            : `${utilization}% reserved of total stock`}
        </span>
      </div>
      <div
        className="wa-inventory-row__bar"
        role="meter"
        aria-label={`${label} utilization`}
        aria-valuenow={utilization ?? 0}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span
          className="wa-inventory-row__fill"
          style={{ width: `${utilization ?? 0}%` }}
        />
      </div>
    </div>
  );
}

function CenterInventoryCard({ center }) {
  return (
    <article className="wa-center-card">
      <header className="wa-center-card__head">
        <div>
          <h3 className="wa-center-card__id">{center.centerId}</h3>
          <p className="wa-center-card__name">{center.centerName}</p>
        </div>
      </header>
      <ResourceLine label="Blankets" resource={center.blankets} />
      <ResourceLine label="Jackets" resource={center.jackets} />
    </article>
  );
}

export default function InventoryCentersPage() {
  const { centers, summary, isLoading, error, refresh } = useInventoryCenters();

  const retry = useCallback(() => refresh(), [refresh]);

  return (
    <>
      <header className="wa-hero">
        <div>
          <h1 className="wa-hero__title">Inventory Centers</h1>
          <p className="wa-hero__subtitle">
            Live stock positions for every WinterAid resource center, with
            total, reserved, and available quantities per item type and the
            share of each center's stock committed to shelter requests.
          </p>
        </div>
        <span className="wa-hero__badge">
          <span className="wa-hero__pulse" aria-hidden="true" />
          Live operations
        </span>
      </header>

      {isLoading && (
        <p className="wa-status wa-status--loading" role="status">
          Loading inventory centers from the WinterAid backend…
        </p>
      )}

      {!isLoading && error && (
        <p className="wa-status wa-status--fallback" role="alert">
          Inventory could not be loaded: {error}
        </p>
      )}

      {!isLoading && error && (
        <div className="wa-panel wa-form-panel">
          <div className="wa-form__actions">
            <button className="wa-btn" type="button" onClick={retry}>
              Retry Loading Inventory
            </button>
          </div>
        </div>
      )}

      {!isLoading && !error && (
        <p className="wa-status wa-status--live" role="status">
          Showing live inventory data from the WinterAid AWS backend.
        </p>
      )}

      {!isLoading && !error && summary.length > 0 && (
        <StatsGrid stats={summary} />
      )}

      {!isLoading && !error && centers.length > 0 && (
        <div className="wa-panel">
          <header className="wa-panel__head">
            <div>
              <h2 className="wa-panel__title">Center Inventory</h2>
              <p className="wa-panel__subtitle">
                Stock grouped by resource center as reported by the backend
              </p>
            </div>
            <span className="wa-panel__meta">
              {centers.length} center{centers.length === 1 ? '' : 's'}
            </span>
          </header>

          <div className="wa-center-grid">
            {centers.map((center) => (
              <CenterInventoryCard key={center.centerId} center={center} />
            ))}
          </div>
        </div>
      )}

      {!isLoading && !error && centers.length === 0 && (
        <div className="wa-panel">
          <header className="wa-panel__head">
            <div>
              <h2 className="wa-panel__title">Center Inventory</h2>
              <p className="wa-panel__subtitle">
                No inventory records were returned by the backend
              </p>
            </div>
          </header>
          <p className="wa-placeholder__note">
            Stock appears here once inventory records exist for a resource
            center.
          </p>
        </div>
      )}
    </>
  );
}
