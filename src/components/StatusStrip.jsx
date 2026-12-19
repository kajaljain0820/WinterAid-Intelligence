// Shared data-source indicator for pages backed by the AWS API: loading,
// live, or sample-data fallback. Reused by the Overview and Shelter Requests
// screens so both label their data source the same way.

export default function StatusStrip({ isLoading, isFallback, error }) {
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
