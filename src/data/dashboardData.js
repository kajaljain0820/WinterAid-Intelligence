// Sample data for the WinterAid Intelligence dashboard.
//
// This module is the temporary fallback used until the AWS API Gateway
// endpoints are wired up in src/hooks/useDashboardData.js. Every export
// prefixed with SAMPLE_ mirrors the shape the components expect, so the same
// components can render live payloads without changes.

export const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: 'grid' },
  { id: 'shelter-requests', label: 'Shelter Requests', icon: 'inbox' },
  { id: 'nearby', label: 'Nearby Shelters', icon: 'pin' },
  { id: 'fairshare', label: 'FairShare Allocation', icon: 'scale' },
  { id: 'inventory', label: 'Inventory Centers', icon: 'box' },
  { id: 'pickups', label: 'Volunteer Pickups', icon: 'hand' },
  { id: 'history', label: 'Allocation History', icon: 'clock' },
];

// Expected stat shape: { id, label, value, delta }
export const SAMPLE_STATS = [
  { id: 'total-requests', label: 'Total Requests', value: 128, delta: '+12 this week' },
  { id: 'open-requests', label: 'Open Requests', value: 23, delta: '4 marked critical' },
  { id: 'resources-reserved', label: 'Resources Reserved', value: 6420, delta: 'Across 2 centers' },
  { id: 'active-centers', label: 'Active Centers', value: 2, delta: 'C101 and C102 online' },
];

// Expected request shape:
// { id, shelterId, resourceType, quantity, urgency, status }
export const SAMPLE_REQUESTS = [
  {
    id: 'REQ-1041',
    shelterId: 'S-201',
    resourceType: 'Blankets',
    quantity: 350,
    urgency: 'Critical',
    status: 'Pending',
  },
  {
    id: 'REQ-1040',
    shelterId: 'S-204',
    resourceType: 'Jackets',
    quantity: 120,
    urgency: 'High',
    status: 'Approved',
  },
  {
    id: 'REQ-1039',
    shelterId: 'S-198',
    resourceType: 'Blankets',
    quantity: 500,
    urgency: 'Medium',
    status: 'Fulfilled',
  },
  {
    id: 'REQ-1038',
    shelterId: 'S-187',
    resourceType: 'Jackets',
    quantity: 80,
    urgency: 'Critical',
    status: 'In Progress',
  },
  {
    id: 'REQ-1037',
    shelterId: 'S-190',
    resourceType: 'Blankets',
    quantity: 210,
    urgency: 'Low',
    status: 'Fulfilled',
  },
];

// Expected center shape:
// { centerId, centerName, blankets: { available, reserved },
//   jackets: { available, reserved } }
export const SAMPLE_INVENTORY = [
  {
    centerId: 'C101',
    centerName: 'North Regional Depot',
    blankets: { available: 2450, reserved: 820 },
    jackets: { available: 940, reserved: 310 },
  },
  {
    centerId: 'C102',
    centerName: 'South Regional Depot',
    blankets: { available: 1780, reserved: 640 },
    jackets: { available: 610, reserved: 190 },
  },
];
