// Pure geographic utilities for WinterAid Nearby Shelter Discovery.
// Uses the Haversine formula to compute great-circle distance in kilometers
// between two WGS-84 coordinate pairs. Zero external dependencies.

const EARTH_RADIUS_KM = 6371;

function toRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

export function isValidCoordinates(point) {
  if (!point || typeof point !== 'object') return false;
  const { latitude, longitude } = point;
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

/**
 * Computes the great-circle distance in kilometers between two points
 * carrying numeric { latitude, longitude } properties. Returns null if
 * either point has missing or invalid coordinates.
 */
export function calculateDistanceKm(from, to) {
  if (!isValidCoordinates(from) || !isValidCoordinates(to)) {
    return null;
  }

  const dLat = toRadians(to.latitude - from.latitude);
  const dLon = toRadians(to.longitude - from.longitude);
  const lat1 = toRadians(from.latitude);
  const lat2 = toRadians(to.latitude);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) *
      Math.cos(lat2) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}
