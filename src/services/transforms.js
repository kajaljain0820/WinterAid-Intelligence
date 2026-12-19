// Pure mapping functions that turn AWS API Gateway payloads into the shapes
// the dashboard components expect. No network or React code here, so these
// are trivial to reason about and reuse.

const RESOURCE_LABELS = {
  BLANKET: 'Blankets',
  BLANKETS: 'Blankets',
  JACKET: 'Jackets',
  JACKETS: 'Jackets',
};

// Client-side display labels for known centers; anything new from the API
// falls back to a neutral name since /inventory carries no center names.
const CENTER_NAMES = {
  C101: 'North Regional Depot',
  C102: 'South Regional Depot',
};

function titleCase(value) {
  return String(value)
    .toLowerCase()
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function resourceLabel(itemType) {
  const key = String(itemType ?? '').toUpperCase();
  return RESOURCE_LABELS[key] ?? titleCase(key || 'Resource');
}

// GET /requests payload -> rows shaped for RequestsTable:
// { id, shelterId, resourceType, quantity, urgency, status } plus optional
// pass-through fields (allocatedQuantity, peopleInNeed, deprivationScore,
// createdAt, updatedAt) that pages can display without another mapping layer.
export function normalizeRequests(payload) {
  const rows = Array.isArray(payload?.requests) ? payload.requests : [];
  return rows.map((row) => ({
    id: row.requestId,
    shelterId: row.shelterId,
    resourceType: resourceLabel(row.itemType),
    quantity: row.quantity ?? 0,
    urgency: titleCase(row.urgency ?? 'Medium'),
    status: titleCase(row.status ?? 'Open'),
    allocatedQuantity: row.allocatedQuantity ?? 0,
    peopleInNeed: row.peopleInNeed ?? 0,
    deprivationScore: row.deprivationScore ?? null,
    createdAt: row.createdAt ?? null,
    updatedAt: row.updatedAt ?? null,
  }));
}

// Form values -> the confirmed POST /requests body shape. Only the five
// backend-defined fields are sent; requestId and timestamps are generated
// server-side. Values are coerced to the numbers the API expects.
export function buildCreateRequestPayload({ shelterId, itemType, quantity, peopleInNeed, urgency }) {
  return {
    shelterId: shelterId.trim().toUpperCase(),
    itemType: String(itemType).toUpperCase(),
    quantity: Number(quantity),
    peopleInNeed: Number(peopleInNeed),
    urgency: String(urgency).toUpperCase(),
  };
}

// GET /inventory payload -> center-wise data for the inventory components.
//
// The API returns one flat record per (centerId, itemType). Group them by
// centerId, exposing both named blankets/jackets fields (for the existing
// components) and a generic resources list that preserves any other item
// types the backend reports later.
export function normalizeInventory(payload) {
  const records = Array.isArray(payload?.inventory) ? payload.inventory : [];

  const centers = new Map();

  for (const record of records) {
    const centerId = record.centerId;
    if (!centerId) continue;

    if (!centers.has(centerId)) {
      centers.set(centerId, {
        centerId,
        centerName: CENTER_NAMES[centerId] ?? 'Resource Center',
        resources: [],
      });
    }

    const center = centers.get(centerId);
    const resource = {
      itemType: record.itemType,
      label: resourceLabel(record.itemType),
      available: record.available ?? 0,
      reserved: record.reserved ?? 0,
      totalStock: record.totalStock ?? 0,
    };
    center.resources.push(resource);

    const field = String(record.itemType ?? '').toUpperCase();
    if (field === 'BLANKET' || field === 'BLANKETS') {
      center.blankets = resource;
    } else if (field === 'JACKET' || field === 'JACKETS') {
      center.jackets = resource;
    }
  }

  return Array.from(centers.values()).sort((a, b) =>
    a.centerId.localeCompare(b.centerId),
  );
}

// Dashboard statistics derived entirely from live payloads.
export function deriveStats(requestsPayload, inventoryPayload) {
  const requests = Array.isArray(requestsPayload?.requests)
    ? requestsPayload.requests
    : [];
  const inventory = Array.isArray(inventoryPayload?.inventory)
    ? inventoryPayload.inventory
    : [];

  const totalRequests = requests.length;
  const openRequests = requests.filter(
    (row) => String(row.status ?? '').toUpperCase() === 'OPEN',
  ).length;
  const criticalRequests = requests.filter(
    (row) => String(row.urgency ?? '').toUpperCase() === 'CRITICAL',
  ).length;
  const resourcesReserved = inventory.reduce(
    (sum, row) => sum + (row.reserved ?? 0),
    0,
  );
  const centerIds = Array.from(
    new Set(inventory.map((row) => row.centerId).filter(Boolean)),
  );

  return [
    {
      id: 'total-requests',
      label: 'Total Requests',
      value: totalRequests,
      delta: `${openRequests} currently open`,
    },
    {
      id: 'open-requests',
      label: 'Open Requests',
      value: openRequests,
      delta: criticalRequests
        ? `${criticalRequests} marked critical`
        : 'None marked critical',
    },
    {
      id: 'resources-reserved',
      label: 'Resources Reserved',
      value: resourcesReserved,
      delta: `Across ${centerIds.length} center${centerIds.length === 1 ? '' : 's'}`,
    },
    {
      id: 'active-centers',
      label: 'Active Centers',
      value: centerIds.length,
      delta: centerIds.length ? centerIds.join(' · ') : 'No centers reporting',
    },
  ];
}
