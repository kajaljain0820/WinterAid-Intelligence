// Pure mapping functions that turn AWS API Gateway payloads into the shapes
// the dashboard components expect. No network or React code here, so these
// are trivial to reason about and reuse.

import { calculateDistanceKm, isValidCoordinates } from '../utils/geo';

const RESOURCE_LABELS = {
  BLANKET: 'Blankets',
  BLANKETS: 'Blankets',
  JACKET: 'Jackets',
  JACKETS: 'Jackets',
};

// Display name derived from the centerId itself; the backend provides no
// center names or online/offline status fields.
function centerDisplayName(centerId) {
  return `Center ${centerId}`;
}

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
// types the backend reports later. The API carries no center names or status
// flags, so the display name is derived from the centerId itself.
export function normalizeInventory(payload) {
  const records = Array.isArray(payload?.inventory) ? payload.inventory : [];

  const centers = new Map();

  for (const record of records) {
    const centerId = record.centerId;
    if (!centerId) continue;

    if (!centers.has(centerId)) {
      centers.set(centerId, {
        centerId,
        centerName: centerDisplayName(centerId),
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

// POST /allocate payload -> rows shaped for AllocationPlanTable:
// { requestId, shelterId, resourceType, priorityScore, requested, allocated,
//   unfulfilled, status, assignedCenters }.
// assignedCenters elements ({ centerId, quantity }) are passed through as
// returned by the backend.
export function normalizeAllocations(payload) {
  const rows = Array.isArray(payload?.allocations) ? payload.allocations : [];
  return rows.map((row) => ({
    requestId: row.requestId,
    shelterId: row.shelterId,
    resourceType: resourceLabel(row.itemType),
    priorityScore: row.priorityScore ?? 0,
    requested: row.requested ?? 0,
    allocated: row.allocated ?? 0,
    unfulfilled: row.unfulfilled ?? 0,
    status: titleCase(row.status ?? 'Pending'),
    assignedCenters: Array.isArray(row.assignedCenters)
      ? row.assignedCenters
      : [],
  }));
}

// Summary metrics for the FairShare plan stat cards, derived only from the
// live allocation payload.
export function derivePlanSummary(payload, allocations) {
  const totalRequests =
    typeof payload?.totalRequests === 'number' ? payload.totalRequests : allocations.length;
  const unitsRequested = allocations.reduce((sum, row) => sum + row.requested, 0);
  const unitsAllocated = allocations.reduce((sum, row) => sum + row.allocated, 0);
  const unitsUnfulfilled = allocations.reduce((sum, row) => sum + row.unfulfilled, 0);
  const centerAssignments = allocations.reduce(
    (count, row) => count + row.assignedCenters.length,
    0,
  );

  return [
    {
      id: 'plan-requests',
      label: 'Total Requests',
      value: totalRequests,
      delta: 'Ranked by priority score',
    },
    {
      id: 'plan-requested',
      label: 'Total Units Requested',
      value: unitsRequested,
      delta: 'Across ranked requests',
    },
    {
      id: 'plan-allocated',
      label: 'Total Units Allocated',
      value: unitsAllocated,
      delta: `${centerAssignments} center assignment${centerAssignments === 1 ? '' : 's'}`,
    },
    {
      id: 'plan-unfulfilled',
      label: 'Total Units Unfulfilled',
      value: unitsUnfulfilled,
      delta: unitsUnfulfilled ? 'Awaiting restock' : 'Fully covered',
    },
  ];
}

// GET /allocations payload -> rows shaped for the Allocation History table:
// { allocationId, requestId, shelterId, centerId, resourceType, quantity,
//   priorityScore, status, createdAt }. Rows are sorted newest first by the
// backend-provided createdAt timestamp.
export function normalizeAllocationHistory(payload) {
  const rows = Array.isArray(payload?.allocations) ? payload.allocations : [];
  return rows
    .map((row) => ({
      allocationId: row.allocationId,
      requestId: row.requestId,
      shelterId: row.shelterId,
      centerId: row.centerId,
      resourceType: resourceLabel(row.itemType),
      quantity: row.quantity ?? 0,
      priorityScore: row.priorityScore ?? 0,
      status: titleCase(row.status ?? 'Pending'),
      createdAt: row.createdAt ?? null,
    }))
    .sort((a, b) => {
      const timeA = a.createdAt ? Date.parse(a.createdAt) : 0;
      const timeB = b.createdAt ? Date.parse(b.createdAt) : 0;
      return timeB - timeA;
    });
}

// Summary metrics for the Allocation History stat cards, derived only from
// the live allocation records.
export function deriveHistorySummary(rows) {
  const unitsReserved = rows.reduce((sum, row) => sum + row.quantity, 0);
  const centerIds = Array.from(
    new Set(rows.map((row) => row.centerId).filter(Boolean)),
  );

  return [
    {
      id: 'history-records',
      label: 'Allocation Records',
      value: rows.length,
      delta: 'Committed allocation entries',
    },
    {
      id: 'history-units',
      label: 'Units Reserved',
      value: unitsReserved,
      delta: 'Total quantity committed',
    },
    {
      id: 'history-centers',
      label: 'Centers Involved',
      value: centerIds.length,
      delta: centerIds.length ? centerIds.join(' · ') : 'No centers yet',
    },
  ];
}

// GET /claims payload -> claim rows keyed by allocationId:
// { allocationId, volunteerId, status, claimedAt, releasedAt, inTransitAt,
//   deliveredAt, recipientName, deliveryNote }.
export function normalizeClaims(payload) {
  const rows = Array.isArray(payload?.claims) ? payload.claims : [];
  return rows.map((row) => ({
    allocationId: row.allocationId,
    volunteerId: row.volunteerId ?? null,
    status: titleCase(row.status ?? 'Claimed'),
    claimedAt: row.claimedAt ?? null,
    releasedAt: row.releasedAt ?? null,
    inTransitAt: row.inTransitAt ?? null,
    deliveredAt: row.deliveredAt ?? null,
    recipientName: row.recipientName ?? null,
    deliveryNote: row.deliveryNote ?? null,
  }));
}

// Summary metrics for the Inventory Centers page, derived from the grouped
// live inventory records: active centers, summed totalStock, summed reserved,
// and summed available across every (center, itemType) record.
export function deriveInventorySummary(centers) {
  const resources = centers.flatMap((center) => center.resources ?? []);
  const totalStock = resources.reduce((sum, row) => sum + row.totalStock, 0);
  const reserved = resources.reduce((sum, row) => sum + row.reserved, 0);
  const available = resources.reduce((sum, row) => sum + row.available, 0);
  const itemTypes = Array.from(
    new Set(resources.map((row) => row.itemType).filter(Boolean)),
  );

  return [
    {
      id: 'inventory-centers',
      label: 'Active Centers',
      value: centers.length,
      delta: centers.length
        ? centers.map((center) => center.centerId).join(' · ')
        : 'No centers reporting',
    },
    {
      id: 'inventory-stock',
      label: 'Total Stock',
      value: totalStock,
      delta: 'Across all centers and item types',
    },
    {
      id: 'inventory-reserved',
      label: 'Reserved Units',
      value: reserved,
      delta: 'Committed to shelter requests',
    },
    {
      id: 'inventory-available',
      label: 'Available Units',
      value: available,
      delta: itemTypes.length
        ? `${itemTypes.join(' · ')} tracked`
        : 'No item types tracked',
    },
  ];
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

const URGENCY_RANK = {
  CRITICAL: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

function toNumberOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

// GET /shelters payload -> normalized shelter metadata rows.
export function normalizeShelters(payload) {
  const rows = Array.isArray(payload?.shelters) ? payload.shelters : [];
  return rows.map((row) => ({
    shelterId: row.shelterId,
    name: row.name || `Shelter ${row.shelterId}`,
    locality: row.locality ?? '',
    city: row.city ?? '',
    latitude: toNumberOrNull(row.latitude),
    longitude: toNumberOrNull(row.longitude),
    isDemoData: Boolean(row.isDemoData),
    active: row.active !== false,
  }));
}

// GET /centers payload -> normalized collection center metadata rows.
export function normalizeCenters(payload) {
  const rows = Array.isArray(payload?.centers) ? payload.centers : [];
  return rows
    .map((row) => ({
      centerId: row.centerId,
      name: row.name || `Center ${row.centerId}`,
      locality: row.locality ?? '',
      city: row.city ?? '',
      latitude: toNumberOrNull(row.latitude),
      longitude: toNumberOrNull(row.longitude),
      isDemoData: Boolean(row.isDemoData),
      active: row.active !== false,
    }))
    .sort((a, b) => a.centerId.localeCompare(b.centerId));
}

// Joins shelter location metadata with live shelter request needs and computes
// Haversine distance from the selected origin collection center.
// Shelters missing valid coordinates remain visible with distanceKm: null
// when the radius filter is "All", and are sorted after located shelters.
export function buildNearbyShelters({
  shelters,
  requests,
  originCenter,
  maxDistanceKm = null,
}) {
  const needsByShelter = new Map();

  for (const req of requests) {
    const shelterId = req.shelterId;
    if (!shelterId) continue;

    if (!needsByShelter.has(shelterId)) {
      needsByShelter.set(shelterId, {
        openRequests: 0,
        totalRequests: 0,
        blanketsNeeded: 0,
        jacketsNeeded: 0,
        highestUrgency: null,
        statuses: new Set(),
      });
    }

    const entry = needsByShelter.get(shelterId);
    entry.totalRequests += 1;
    const statusUpper = String(req.status ?? '').toUpperCase();
    entry.statuses.add(titleCase(req.status ?? 'Open'));

    const isOpen = statusUpper === 'OPEN';
    if (isOpen) {
      entry.openRequests += 1;
    }

    const remaining = Math.max(0, (req.quantity ?? 0) - (req.allocatedQuantity ?? 0));
    const itemUpper = String(req.resourceType ?? req.itemType ?? '').toUpperCase();
    if (remaining > 0) {
      if (itemUpper.startsWith('BLANKET')) entry.blanketsNeeded += remaining;
      if (itemUpper.startsWith('JACKET')) entry.jacketsNeeded += remaining;
    }

    const urgencyUpper = String(req.urgency ?? '').toUpperCase();
    const currentRank = URGENCY_RANK[entry.highestUrgency?.toUpperCase()] ?? 0;
    if ((URGENCY_RANK[urgencyUpper] ?? 0) > currentRank) {
      entry.highestUrgency = titleCase(urgencyUpper);
    }
  }

  const originHasCoords = isValidCoordinates(originCenter);
  const combined = shelters.map((shelter) => {
    const distanceKm = originHasCoords
      ? calculateDistanceKm(originCenter, shelter)
      : null;
    const needs = needsByShelter.get(shelter.shelterId) ?? {
      openRequests: 0,
      totalRequests: 0,
      blanketsNeeded: 0,
      jacketsNeeded: 0,
      highestUrgency: null,
      statuses: new Set(),
    };

    return {
      ...shelter,
      distanceKm,
      hasLocation: isValidCoordinates(shelter),
      openRequests: needs.openRequests,
      totalRequests: needs.totalRequests,
      blanketsNeeded: needs.blanketsNeeded,
      jacketsNeeded: needs.jacketsNeeded,
      highestUrgency: needs.highestUrgency,
      statuses: Array.from(needs.statuses),
    };
  });

  const filtered =
    typeof maxDistanceKm === 'number'
      ? combined.filter(
          (row) => row.distanceKm !== null && row.distanceKm <= maxDistanceKm,
        )
      : combined;

  return filtered.sort((a, b) => {
    if (a.distanceKm === null && b.distanceKm === null) {
      return a.shelterId.localeCompare(b.shelterId);
    }
    if (a.distanceKm === null) return 1;
    if (b.distanceKm === null) return -1;
    return a.distanceKm - b.distanceKm;
  });
}

export function deriveNearbySummary({ allShelters, visibleShelters, originCenter, maxDistanceKm }) {
  const locatedCount = allShelters.filter((s) => isValidCoordinates(s)).length;
  const openNearby = visibleShelters.reduce((sum, s) => sum + s.openRequests, 0);
  const unitsNeeded = visibleShelters.reduce(
    (sum, s) => sum + s.blanketsNeeded + s.jacketsNeeded,
    0,
  );

  return [
    {
      id: 'nearby-total',
      label: 'Total Shelters',
      value: allShelters.length,
      delta: `${locatedCount} with coordinates`,
    },
    {
      id: 'nearby-in-radius',
      label: maxDistanceKm ? `Within ${maxDistanceKm} km` : 'Showing All',
      value: visibleShelters.length,
      delta: originCenter ? `From ${originCenter.centerId}` : 'No origin selected',
    },
    {
      id: 'nearby-open-requests',
      label: 'Open Requests Nearby',
      value: openNearby,
      delta: 'In current radius filter',
    },
    {
      id: 'nearby-units-needed',
      label: 'Remaining Units Needed',
      value: unitsNeeded,
      delta: 'Blankets + jackets',
    },
  ];
}
