import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchInventory } from '../services/api';
import {
  deriveInventorySummary,
  normalizeInventory,
} from '../services/transforms';

// Data source for the Inventory Centers page: live inventory records from
// GET /inventory. There is deliberately no sample fallback — the page shows
// real grouped stock levels or an explicit error, never mock records.

export default function useInventoryCenters() {
  const [centers, setCenters] = useState([]);
  const [summary, setSummary] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const payload = await fetchInventory();
        const grouped = normalizeInventory(payload);

        if (cancelled) return;
        setCenters(grouped);
        setSummary(deriveInventorySummary(grouped));
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setCenters([]);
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
      centers,
      summary,
      isLoading,
      error,
      refresh,
    }),
    [centers, summary, isLoading, error, refresh],
  );
}
