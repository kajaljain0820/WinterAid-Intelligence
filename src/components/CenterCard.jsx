import InventoryRow from './InventoryRow';

// Prefer the generic resources list produced by the inventory normalizer,
// which covers every itemType the backend reports. Fall back to the legacy
// blankets/jackets fields so the bundled sample data still renders.

function toResourceRows(center) {
  if (Array.isArray(center.resources) && center.resources.length > 0) {
    return center.resources.map((resource) => ({
      label: resource.label,
      available: resource.available ?? 0,
      reserved: resource.reserved ?? 0,
    }));
  }

  return [
    {
      label: 'Blankets',
      available: center.blankets?.available ?? 0,
      reserved: center.blankets?.reserved ?? 0,
    },
    {
      label: 'Jackets',
      available: center.jackets?.available ?? 0,
      reserved: center.jackets?.reserved ?? 0,
    },
  ];
}

export default function CenterCard({ center }) {
  return (
    <article className="wa-center-card">
      <header className="wa-center-card__head">
        <div>
          <h3 className="wa-center-card__id">{center.centerId}</h3>
          <p className="wa-center-card__name">{center.centerName}</p>
        </div>
        <span className="wa-center-card__status">Online</span>
      </header>
      {toResourceRows(center).map((resource) => (
        <InventoryRow
          key={resource.label}
          label={resource.label}
          available={resource.available}
          reserved={resource.reserved}
        />
      ))}
    </article>
  );
}
