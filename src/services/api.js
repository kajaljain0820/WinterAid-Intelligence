// Service layer for the WinterAid Intelligence AWS API Gateway backend.
//
// Every network concern lives here: URL building, method and body handling,
// timeouts, status handling, and payload validation. Components and hooks only
// see shaped data produced by src/services/transforms.js.

import {
  API_BASE_URL,
  API_TIMEOUT_MS,
  ENDPOINTS,
} from '../config/apiConfig';

let authHandlers = {
  getToken: null,
  onUnauthorized: null,
};

export function setAuthHandlers({ getToken = null, onUnauthorized = null } = {}) {
  authHandlers = { getToken, onUnauthorized };
}

export class ApiError extends Error {
  constructor(message, { status, endpoint } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.endpoint = endpoint;
  }
}

async function request(endpoint, { method = 'GET', body } = {}) {
  if (!API_BASE_URL) {
    throw new ApiError(
      'API base URL is not configured. Set VITE_API_BASE_URL and restart the dev server.',
      { endpoint },
    );
  }

  const token = authHandlers.getToken ? await authHandlers.getToken() : null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
      signal: controller.signal,
    });

    if (response.status === 401) {
      if (authHandlers.onUnauthorized) {
        authHandlers.onUnauthorized();
      }
      throw new ApiError(
        'Your session has expired. Please sign in again.',
        { status: 401, endpoint },
      );
    }

    if (response.status === 403) {
      throw new ApiError(
        'You do not have permission to perform this action.',
        { status: 403, endpoint },
      );
    }

    if (!response.ok) {
      let message = `Request to ${endpoint} failed with status ${response.status}`;
      try {
        const errorText = await response.text();
        if (errorText) {
          const errorPayload = JSON.parse(errorText);
          if (typeof errorPayload?.message === 'string' && errorPayload.message.trim()) {
            message = errorPayload.message;
          }
        }
      } catch {
        // Keep the default HTTP status error message when body is not JSON.
      }
      throw new ApiError(message, { status: response.status, endpoint });
    }

    // POST success responses may carry an empty body (204) or JSON; accept both.
    const text = await response.text();
    if (!text) return null;

    const payload = JSON.parse(text);
    if (payload?.success === false) {
      throw new ApiError(
        `Request to ${endpoint} returned an unsuccessful payload`,
        { endpoint },
      );
    }

    return payload;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error.name === 'AbortError') {
      throw new ApiError(`Request to ${endpoint} timed out`, { endpoint });
    }
    throw new ApiError(error.message, { endpoint });
  } finally {
    clearTimeout(timeout);
  }
}

// GET /requests -> { success, count, requests: [...] }
export function fetchRequests() {
  return request(ENDPOINTS.requests);
}

// GET /inventory -> { success, count, inventory: [...] }
export function fetchInventory() {
  return request(ENDPOINTS.inventory);
}

// GET /allocations -> { success, count, allocations: [...] }
// Committed allocation history records from the WinterAid backend.
export function fetchAllocations() {
  return request(ENDPOINTS.allocationsHistory);
}

// GET /claims -> { success, count, claims: [...] }
// Volunteer pickup claims for committed allocations.
export function fetchClaims() {
  return request(ENDPOINTS.claims);
}

// GET /shelters -> { success, count, shelters: [...] }
// Shelter location metadata (Pune/PCMC demo geography).
export function fetchShelters() {
  return request(ENDPOINTS.shelters);
}

// GET /centers -> { success, count, centers: [...] }
// Collection center location metadata.
export function fetchCenters() {
  return request(ENDPOINTS.centers);
}

// POST /claims with { allocationId }; the backend derives volunteerId from
// the verified Cognito JWT sub claim and writes the claim atomically.
export function claimPickup(allocationId) {
  return request(ENDPOINTS.claims, { method: 'POST', body: { allocationId } });
}

// POST /claims/release with { allocationId }; only the authenticated claiming
// volunteer (matching JWT sub) can release a pickup.
export function releasePickup(allocationId) {
  return request(ENDPOINTS.claimsRelease, {
    method: 'POST',
    body: { allocationId },
  });
}

// POST /claims/in-transit with { allocationId }; transitions an active claim
// owned by the authenticated volunteer to IN_TRANSIT.
export function markPickupInTransit(allocationId) {
  return request(ENDPOINTS.claimsInTransit, {
    method: 'POST',
    body: { allocationId },
  });
}

// POST /claims/deliver with { allocationId } and optional recipientName /
// deliveryNote; completes delivery and deducts reserved inventory atomically.
export function markPickupDelivered({ allocationId, recipientName, deliveryNote }) {
  const body = { allocationId };
  const trimmedRecipient = recipientName?.trim();
  const trimmedNote = deliveryNote?.trim();
  if (trimmedRecipient) body.recipientName = trimmedRecipient;
  if (trimmedNote) body.deliveryNote = trimmedNote;
  return request(ENDPOINTS.claimsDeliver, { method: 'POST', body });
}

// POST /requests with the confirmed body shape:
// { shelterId, itemType, quantity, peopleInNeed, urgency }.
// requestId and timestamps are generated by the backend.
export function createRequest(payload) {
  return request(ENDPOINTS.requests, { method: 'POST', body: payload });
}

// POST /allocate with an empty JSON body. Returns the generated FairShare
// plan; generating a plan does not modify any backend state.
export function generateAllocationPlan() {
  return request(ENDPOINTS.allocate, { method: 'POST', body: {} });
}

// POST /commit-allocations with the raw allocations array from POST /allocate
// wrapped in the { allocations } envelope the backend handler expects (it
// reads body.allocations), plus a client-generated commitId enabling
// idempotent replays. The allocation objects themselves are sent verbatim —
// never the display-normalized rows produced by
// transforms.normalizeAllocations.
export function commitAllocations(allocations, commitId) {
  return request(ENDPOINTS.commitAllocations, {
    method: 'POST',
    body: commitId ? { allocations, commitId } : { allocations },
  });
}
