// Service layer for the WinterAid Intelligence AWS API Gateway backend.
//
// Every network concern lives here: URL building, timeouts, status handling,
// and payload validation. Components and hooks only see typed, shaped data
// from src/services/transforms.js.

import {
  API_BASE_URL,
  API_TIMEOUT_MS,
  ENDPOINTS,
} from '../config/apiConfig';

export class ApiError extends Error {
  constructor(message, { status, endpoint } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.endpoint = endpoint;
  }
}

async function request(endpoint) {
  if (!API_BASE_URL) {
    throw new ApiError(
      'API base URL is not configured. Set VITE_API_BASE_URL and restart the dev server.',
      { endpoint },
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new ApiError(
        `Request to ${endpoint} failed with status ${response.status}`,
        { status: response.status, endpoint },
      );
    }

    const payload = await response.json();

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

// GET /inventory -> { success, count, inventory: [...] }
export function fetchInventory() {
  return request(ENDPOINTS.inventory);
}

// GET /requests -> { success, count, requests: [...] }
export function fetchRequests() {
  return request(ENDPOINTS.requests);
}
