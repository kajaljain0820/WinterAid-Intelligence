import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchInventory, fetchRequests } from '../services/api';
import {
  deriveStats,
  normalizeInventory,
  normalizeRequests,
} from '../services/transforms';
import {
  SAMPLE_INVENTORY,
  SAMPLE_REQUESTS,
  SAMPLE_STATS,
} from '../data/dashboardData';

// Single data source for the Overview screen. Loads /inventory and /requests
// in parallel from the AWS API Gateway; on any failure the bundled sample data
// stays rendered and `isFallback` flags it so the UI can label the source.

const SAMPLE_DATA = {
  stats: SAMPLE_STATS,
  requests: SAMPLE_REQUESTS,
  inventory: SAMPLE_INVENTORY,
};

export default function useDashboardData() {
  const [data, setData] = useState(SAMPLE_DATA);
  const [isLoading, setIsLoading] = useState(true);
  const [isFallback, setIsFallback] = useState(false);
  const [error, setError] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [inventoryPayload, requestsPayload] = await Promise.all([
          fetchInventory(),
          fetchRequests(),
        ]);

        const next = {
          stats: deriveStats(requestsPayload, inventoryPayload),
          requests: normalizeRequests(requestsPayload),
          inventory: normalizeInventory(inventoryPayload),
        };

        if (cancelled) return;
        setData(next);
        setIsFallback(false);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        // Keep the dashboard populated with the bundled sample data and
        // surface why the live source was unavailable.
        setData(SAMPLE_DATA);
        setIsFallback(true);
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

  return useMemo(
    () => ({
      stats: data.stats,
      requests: data.requests,
      inventory: data.inventory,
      isLoading,
      isFallback,
      error,
      refresh,
    }),
    [data, isLoading, isFallback, error, refresh],
  );
}
