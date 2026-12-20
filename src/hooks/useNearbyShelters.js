import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  fetchCenters,
  fetchRequests,
  fetchShelters,
} from '../services/api';
import {
  buildNearbyShelters,
  deriveNearbySummary,
  normalizeCenters,
  normalizeRequests,
  normalizeShelters,
} from '../services/transforms';

// Data source for the Nearby Shelters page: joins live shelter metadata,
// collection center coordinates, and live shelter requests. No fake fallback
// API responses are used — if the backend fails, an explicit error is shown.

export default function useNearbyShelters() {
  const [centers, setCenters] = useState([]);
  const [shelters, setShelters] = useState([]);
  const [requests, setRequests] = useState([]);
  const [selectedCenterId, setSelectedCenterId] = useState('C101');
  const [maxDistanceKm, setMaxDistanceKm] = useState(null); // null = All
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [centersPayload, sheltersPayload, requestsPayload] =
          await Promise.all([
            fetchCenters(),
            fetchShelters(),
            fetchRequests(),
          ]);

        if (cancelled) return;
        const nextCenters = normalizeCenters(centersPayload);
        const nextShelters = normalizeShelters(sheltersPayload);
        const nextRequests = normalizeRequests(requestsPayload);

        setCenters(nextCenters);
        setShelters(nextShelters);
        setRequests(nextRequests);
        setSelectedCenterId((current) => {
          if (nextCenters.some((c) => c.centerId === current)) return current;
          return nextCenters[0]?.centerId ?? '';
        });
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setCenters([]);
        setShelters([]);
        setRequests([]);
        setError(err.message);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  const refresh = useCallback(() => {
    setIsLoading(true);
    setReloadToken((token) => token + 1);
  }, []);

  const originCenter = useMemo(
    () =>
      centers.find((c) => c.centerId === selectedCenterId) ??
      centers[0] ??
      null,
    [centers, selectedCenterId],
  );

  const visibleShelters = useMemo(
    () =>
      buildNearbyShelters({
        shelters,
        requests,
        originCenter,
        maxDistanceKm,
      }),
    [shelters, requests, originCenter, maxDistanceKm],
  );

  const summary = useMemo(
    () =>
      deriveNearbySummary({
        allShelters: shelters,
        visibleShelters,
        originCenter,
        maxDistanceKm,
      }),
    [shelters, visibleShelters, originCenter, maxDistanceKm],
  );

  const hasDemoData = useMemo(
    () =>
      centers.some((c) => c.isDemoData) || shelters.some((s) => s.isDemoData),
    [centers, shelters],
  );

  return useMemo(
    () => ({
      centers,
      originCenter,
      selectedCenterId,
      setSelectedCenterId,
      maxDistanceKm,
      setMaxDistanceKm,
      visibleShelters,
      allSheltersCount: shelters.length,
      summary,
      hasDemoData,
      isLoading,
      error,
      refresh,
    }),
    [
      centers,
      originCenter,
      selectedCenterId,
      maxDistanceKm,
      visibleShelters,
      shelters.length,
      summary,
      hasDemoData,
      isLoading,
      error,
      refresh,
    ],
  );
}
