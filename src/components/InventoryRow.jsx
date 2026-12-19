// One labeled stock line with an availability meter. Reusable for any
// resource type, not just blankets and jackets.

export default function InventoryRow({ label, available, reserved }) {
  const total = available + reserved;
  const availablePct = total ? Math.round((available / total) * 100) : 0;
  return (
    <div className="wa-inventory-row">
      <div className="wa-inventory-row__labels">
        <span>{label}</span>
        <span className="wa-inventory-row__counts">
          <strong>{available.toLocaleString()}</strong> available
          <span className="wa-dot" aria-hidden="true">·</span>
          {reserved.toLocaleString()} reserved
        </span>
      </div>
      <div
        className="wa-inventory-row__bar"
        role="meter"
        aria-label={`${label} available`}
        aria-valuenow={availablePct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span className="wa-inventory-row__fill" style={{ width: `${availablePct}%` }} />
      </div>
    </div>
  );
}
