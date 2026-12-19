import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchAllocations } from '../services/api';
import {
  deriveHistorySummary,
  normalizeAllocationHistory,
} from '../services/transforms';

// Data source for the Allocation History page: live committed allocation
// records from GET /allocations. There is deliberately no sample fallback —
// the page shows real history or an explicit error, never fabricated records.

export default function useAllocationHistory() {
  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const payload = await fetchAllocations();
        const rows = normalizeAllocationHistory(payload);

        if (cancelled) return;
        setRecords(rows);
        setSummary(deriveHistorySummary(rows));
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setRecords([]);
        setSummary([]);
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
      records,
      summary,
      isLoading,
      error,
      refresh,
    }),
    [records, summary, isLoading, error, refresh],
  );
}
