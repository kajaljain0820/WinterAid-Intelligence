import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  commitAllocations,
  generateAllocationPlan,
} from '../services/api';
import {
  derivePlanSummary,
  normalizeAllocations,
} from '../services/transforms';

// Data source for the FairShare Allocation page.
//
// Plan generation (POST /allocate) and plan commitment (POST
// /commit-allocations) are strictly separate, user-initiated actions. The raw
// allocation objects from the /allocate response are retained verbatim for the
// commit body; the normalized rows are display-only and are never sent to the
// backend. There is no sample fallback for plans — the page shows real output
// or an explicit error, never fabricated allocation numbers.

const EMPTY_PLAN = {
  message: null,
  totalRequests: null,
  allocations: [],
};

export default function useFairShareAllocation() {
  const [plan, setPlan] = useState(EMPTY_PLAN);
  const [rawAllocations, setRawAllocations] = useState([]);
  const [summary, setSummary] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [runToken, setRunToken] = useState(0);

  const [isCommitting, setIsCommitting] = useState(false);
  const [committed, setCommitted] = useState(false);
  const [commitMessage, setCommitMessage] = useState(null);
  const [commitError, setCommitError] = useState(null);
  // Client-generated idempotency key, one per generated plan. Retries of the
  // same plan reuse it so the backend can recognize and answer the replay.
  const [commitId, setCommitId] = useState(null);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      try {
        const payload = await generateAllocationPlan();
        const allocations = normalizeAllocations(payload);

        if (cancelled) return;
        setPlan({
          message: payload?.message ?? null,
          totalRequests:
            typeof payload?.totalRequests === 'number'
              ? payload.totalRequests
              : allocations.length,
          allocations,
        });
        // Keep the untouched backend objects for the commit request body.
        setRawAllocations(Array.isArray(payload?.allocations) ? payload.allocations : []);
        setSummary(derivePlanSummary(payload, allocations));
        setError(null);
        setCommitId(globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`);
      } catch (err) {
        if (cancelled) return;
        setPlan(EMPTY_PLAN);
        setRawAllocations([]);
        setSummary([]);
        setError(err.message);
        setCommitId(null);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    run();

    return () => {
      cancelled = true;
    };
  }, [runToken]);

  // A fresh plan resets the commit lifecycle; reruns are always user-initiated.
  const rerunPlan = useCallback(() => {
    setIsLoading(true);
    setRunToken((token) => token + 1);
  }, []);

  const commitPlan = useCallback(async () => {
    if (rawAllocations.length === 0 || isCommitting || committed) {
      return false;
    }

    setIsCommitting(true);
    setCommitError(null);
    setCommitMessage(null);

    try {
      const payload = await commitAllocations(rawAllocations, commitId);

      // Only the backend response confirms that inventory was reserved.
      setCommitMessage(
        payload?.message ?? 'Allocations committed successfully.',
      );
      setCommitted(true);
      return true;
    } catch (err) {
      setCommitError(err.message);
      return false;
    } finally {
      setIsCommitting(false);
    }
  }, [rawAllocations, isCommitting, committed, commitId]);

  // Eligibility for the commit action: a non-empty plan whose every
  // allocation is fully fulfilled (backend-reported requested === allocated,
  // unfulfilled === 0), with no commit running and no prior commit of this
  // plan. Partial plans are surfaced in the UI instead of being committed.
  const canCommit = useMemo(
    () =>
      rawAllocations.length > 0 &&
      !isCommitting &&
      !committed &&
      rawAllocations.every(
        (row) =>
          (row.allocated ?? 0) === (row.requested ?? 0) &&
          (row.unfulfilled ?? 0) === 0 &&
          (row.requested ?? 0) > 0,
      ),
    [rawAllocations, isCommitting, committed],
  );

  // Totals describing exactly what a commit of the retained plan would send,
  // used for the explicit confirmation copy.
  const commitScope = useMemo(
    () => ({
      requests: rawAllocations.length,
      units: rawAllocations.reduce((sum, row) => sum + (row.allocated ?? 0), 0),
    }),
    [rawAllocations],
  );

  return useMemo(
    () => ({
      plan,
      rawAllocations,
      summary,
      isLoading,
      error,
      rerunPlan,
      canCommit,
      commitScope,
      isCommitting,
      committed,
      commitMessage,
      commitError,
      commitPlan,
    }),
    [
      plan,
      rawAllocations,
      summary,
      isLoading,
      error,
      rerunPlan,
      canCommit,
      commitScope,
      isCommitting,
      committed,
      commitMessage,
      commitError,
      commitPlan,
    ],
  );
}
