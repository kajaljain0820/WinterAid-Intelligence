// Central configuration for the WinterAid Intelligence AWS API Gateway backend.
//
// Vite only exposes environment variables prefixed with VITE_ to client code.
// VITE_API_BASE_URL points at the API Gateway root (no stage segment; the
// routes are mounted at the root). Values are read at build/dev-server start
// time, so restart `npm run dev` after changing the .env file.

const env = import.meta.env ?? {};

export const API_BASE_URL = env.VITE_API_BASE_URL ?? '';

export const API_TIMEOUT_MS = Number(env.VITE_API_TIMEOUT_MS) || 10000;

// Path segments appended to API_BASE_URL. Only routes that exist on the
// gateway are listed; do not add speculative endpoints here.
export const ENDPOINTS = {
  inventory: '/inventory',
  requests: '/requests',
  allocate: '/allocate',
  commitAllocations: '/commit-allocations',
  allocationsHistory: '/allocations',
  claims: '/claims',
  claimsRelease: '/claims/release',
  claimsInTransit: '/claims/in-transit',
  claimsDeliver: '/claims/deliver',
  shelters: '/shelters',
  centers: '/centers',
};
