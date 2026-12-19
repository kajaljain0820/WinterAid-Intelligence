import CenterCard from './CenterCard';

function sumField(inventory, field) {
  return inventory.reduce(
    (total, center) => total + (center[field]?.available ?? 0),
    0,
  );
}

export default function InventoryOverview({ inventory }) {
  const totalBlankets = sumField(inventory, 'blankets');
  const totalJackets = sumField(inventory, 'jackets');

  return (
    <div className="wa-panel">
      <header className="wa-panel__head">
        <div>
          <h2 className="wa-panel__title">Inventory Overview</h2>
          <p className="wa-panel__subtitle">
            Stock levels across active resource centers
          </p>
        </div>
        <span className="wa-panel__meta">
          {totalBlankets.toLocaleString()} blankets ·{' '}
          {totalJackets.toLocaleString()} jackets
        </span>
      </header>

      <div className="wa-center-grid">
        {inventory.map((center) => (
          <CenterCard key={center.centerId} center={center} />
        ))}
      </div>
    </div>
  );
}
