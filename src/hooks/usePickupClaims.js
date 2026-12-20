import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  claimPickup,
  fetchAllocations,
  fetchClaims,
  releasePickup,
} from '../services/api';
import {
  normalizeAllocationHistory,
  normalizeClaims,
} from '../services/transforms';

// Data source for the Volunteer Pickups page: committed allocation history
// plus volunteer claims, loaded in parallel. Claim and release actions are
// user-initiated only; after either succeeds both datasets are refetched so
// statuses always reflect AWS state. There is no sample fallback — the page
// shows live records or an explicit error.

export default function usePickupClaims() {
  const [records, setRecords] = useState([]);
  const [claims, setClaims] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionMessage, setActionMessage] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [isActing, setIsActing] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [allocationsPayload, claimsPayload] = await Promise.all([
          fetchAllocations(),
          fetchClaims(),
        ]);

        if (cancelled) return;
        setRecords(normalizeAllocationHistory(allocationsPayload));
        setClaims(normalizeClaims(claimsPayload));
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setRecords([]);
        setClaims([]);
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

  async function reloadAfterAction() {
    try {
      const [allocationsPayload, claimsPayload] = await Promise.all([
        fetchAllocations(),
        fetchClaims(),
      ]);
      setRecords(normalizeAllocationHistory(allocationsPayload));
      setClaims(normalizeClaims(claimsPayload));
    } catch (err) {
      setError(err.message);
    }
  }

  const claim = useCallback(
    async (allocationId) => {
      setIsActing(true);
      setActionError(null);
      setActionMessage(null);
      try {
        const payload = await claimPickup(allocationId);
        setActionMessage(payload?.message ?? 'Pickup claimed successfully.');
        await reloadAfterAction();
        return true;
      } catch (err) {
        setActionError(
          err?.status === 409
            ? 'Sorry! This bundle was just claimed by another volunteer. Please refresh the list and choose another available bundle.'
            : err.message,
        );
        return false;
      } finally {
        setIsActing(false);
      }
    },
    [],
  );

  const release = useCallback(
    async (allocationId) => {
      setIsActing(true);
      setActionError(null);
      setActionMessage(null);
      try {
        const payload = await releasePickup(allocationId);
        setActionMessage(payload?.message ?? 'Pickup released successfully.');
        await reloadAfterAction();
        return true;
      } catch (err) {
        setActionError(err.message);
        return false;
      } finally {
        setIsActing(false);
      }
    },
    [],
  );

  return useMemo(
    () => ({
      records,
      claims,
      isLoading,
      error,
      actionMessage,
      actionError,
      isActing,
      claim,
      release,
      refresh,
    }),
    [
      records,
      claims,
      isLoading,
      error,
      actionMessage,
      actionError,
      isActing,
      claim,
      release,
      refresh,
    ],
  );
}
