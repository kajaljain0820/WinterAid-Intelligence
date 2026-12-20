import Badge from './Badge';
import StatsGrid from './StatsGrid';
import useNearbyShelters from '../hooks/useNearbyShelters';

const RADIUS_OPTIONS = [
  { label: '5 km', value: 5 },
  { label: '10 km', value: 10 },
  { label: '25 km', value: 25 },
  { label: 'All', value: null },
];

const URGENCY_KIND = {
  critical: 'critical',
  high: 'high',
  medium: 'medium',
  low: 'low',
};

function formatDistance(distanceKm, hasLocation) {
  if (!hasLocation) return 'Location unavailable';
  if (distanceKm === null) return '—';
  return `${distanceKm.toFixed(1)} km`;
}

export default function NearbySheltersPage() {
  const {
    centers,
    originCenter,
    selectedCenterId,
    setSelectedCenterId,
    maxDistanceKm,
    setMaxDistanceKm,
    visibleShelters,
    allSheltersCount,
    summary,
    hasDemoData,
    isLoading,
    error,
    refresh,
  } = useNearbyShelters();

  return (
    <>
      <header className="wa-hero">
        <div>
          <h1 className="wa-hero__title">Nearby Shelters</h1>
          <p className="wa-hero__subtitle">
            Discover partner shelters sorted by Haversine distance from a
            collection center, paired with their live blanket and jacket needs.
          </p>
        </div>
        <span className="wa-hero__badge">
          <span className="wa-hero__pulse" aria-hidden="true" />
          Live operations
        </span>
      </header>

      {hasDemoData && (
        <p className="wa-status wa-status--fallback" role="note">
          <strong>DEMO DATA:</strong> Pune and PCMC locality coordinates are
          approximate representative points for demonstration, not verified
          shelter street addresses.
        </p>
      )}

      {isLoading && (
        <p className="wa-status wa-status--loading" role="status">
          Loading shelter locations and live requests…
        </p>
      )}

      {!isLoading && error && (
        <>
          <p className="wa-status wa-status--fallback" role="alert">
            Nearby shelters could not be loaded: {error}
          </p>
          <div className="wa-panel wa-form-panel">
            <div className="wa-form__actions">
              <button className="wa-btn" type="button" onClick={refresh}>
                Retry Loading Nearby Shelters
              </button>
            </div>
          </div>
        </>
      )}

      {!isLoading && !error && (
        <>
          <StatsGrid stats={summary} />

          <div className="wa-panel">
            <header className="wa-panel__head">
              <div>
                <h2 className="wa-panel__title">Shelter Proximity</h2>
                <p className="wa-panel__subtitle">
                  {originCenter
                    ? `Distances measured from ${originCenter.centerId} — ${originCenter.name}`
                    : 'Select a collection center to calculate distances'}
                </p>
              </div>
              <span className="wa-panel__meta">
                {visibleShelters.length} of {allSheltersCount} shelter
                {allSheltersCount === 1 ? '' : 's'}
              </span>
            </header>

            <div className="wa-filter-bar">
              <label className="wa-form__field wa-filter-bar__select">
                <span className="wa-form__label">Origin collection center</span>
                <select
                  className="wa-form__input"
                  value={selectedCenterId}
                  onChange={(event) => setSelectedCenterId(event.target.value)}
                  disabled={centers.length === 0}
                >
                  {centers.length === 0 ? (
                    <option value="">No centers available</option>
                  ) : (
                    centers.map((center) => (
                      <option key={center.centerId} value={center.centerId}>
                        {center.centerId} — {center.name}
                        {center.locality ? ` (${center.locality})` : ''}
                      </option>
                    ))
                  )}
                </select>
              </label>

              <div className="wa-form__field">
                <span className="wa-form__label">Radius filter</span>
                <div className="wa-pill-group" role="group" aria-label="Distance radius">
                  {RADIUS_OPTIONS.map((option) => {
                    const active = maxDistanceKm === option.value;
                    return (
                      <button
                        key={option.label}
                        type="button"
                        className={`wa-pill ${active ? 'wa-pill--active' : ''}`}
                        onClick={() => setMaxDistanceKm(option.value)}
                        aria-pressed={active}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {visibleShelters.length === 0 ? (
              <p className="wa-placeholder__note">
                No shelters fall within{' '}
                {maxDistanceKm ? `${maxDistanceKm} km` : 'the current filter'}.
                Try selecting a larger radius.
              </p>
            ) : (
              <div className="wa-table-wrap">
                <table className="wa-table">
                  <thead>
                    <tr>
                      <th>Shelter ID</th>
                      <th>Name &amp; Locality</th>
                      <th className="wa-num">Distance</th>
                      <th>Urgency</th>
                      <th className="wa-num">Open Reqs</th>
                      <th className="wa-num">Blankets Needed</th>
                      <th className="wa-num">Jackets Needed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleShelters.map((shelter) => (
                      <tr key={shelter.shelterId}>
                        <td className="wa-mono">{shelter.shelterId}</td>
                        <td>
                          <strong>{shelter.name}</strong>
                          {(shelter.locality || shelter.city) && (
                            <span className="wa-subtext">
                              {[shelter.locality, shelter.city]
                                .filter(Boolean)
                                .join(', ')}
                            </span>
                          )}
                        </td>
                        <td className="wa-num wa-mono">
                          {formatDistance(shelter.distanceKm, shelter.hasLocation)}
                        </td>
                        <td>
                          {shelter.highestUrgency ? (
                            <Badge
                              text={shelter.highestUrgency}
                              kind={
                                URGENCY_KIND[
                                  shelter.highestUrgency.toLowerCase()
                                ] ?? 'low'
                              }
                            />
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="wa-num">{shelter.openRequests}</td>
                        <td className="wa-num">
                          {shelter.blanketsNeeded.toLocaleString()}
                        </td>
                        <td className="wa-num">
                          {shelter.jacketsNeeded.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </>
  );
}
