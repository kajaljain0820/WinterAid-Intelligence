import StatsGrid from './StatsGrid';
import RequestsTable from './RequestsTable';
import InventoryOverview from './InventoryOverview';

// Composition-only screen: every dataset arrives as props. The status strip
// communicates loading, live, and sample-fallback states without altering the
// surrounding layout.

function StatusStrip({ isLoading, isFallback, error }) {
  if (isLoading) {
    return (
      <p className="wa-status wa-status--loading" role="status">
        Loading live data from the WinterAid backend…
      </p>
    );
  }

  if (isFallback) {
    return (
      <p className="wa-status wa-status--fallback" role="alert">
        Showing sample data. Live API unavailable
        {error ? `: ${error}` : '.'}
      </p>
    );
  }

  return (
    <p className="wa-status wa-status--live" role="status">
      Showing live data from the WinterAid AWS backend.
    </p>
  );
}

export default function OverviewPage({
  stats,
  requests,
  inventory,
  isLoading,
  isFallback,
  error,
}) {
  return (
    <>
      <header className="wa-hero">
        <div>
          <h1 className="wa-hero__title">Emergency Resource Overview</h1>
          <p className="wa-hero__subtitle">
            WinterAid Intelligence coordinates winter emergency relief by collecting
            shelter requests, reserving inventory at resource centers, and running
            FairShare allocation to distribute blankets and jackets where they are
            needed most.
          </p>
        </div>
        <span className="wa-hero__badge">
          <span className="wa-hero__pulse" aria-hidden="true" />
          Live operations
        </span>
      </header>

      <StatusStrip isLoading={isLoading} isFallback={isFallback} error={error} />

      <StatsGrid stats={stats} />

      <div className="wa-columns">
        <RequestsTable requests={requests} />
        <InventoryOverview inventory={inventory} />
      </div>
    </>
  );
}
