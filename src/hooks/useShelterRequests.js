import { useCallback, useEffect, useMemo, useState } from 'react';
import { createRequest, fetchRequests } from '../services/api';
import { normalizeRequests } from '../services/transforms';
import { SAMPLE_REQUESTS } from '../data/dashboardData';

// Data source for the Shelter Requests page: loads the live request list from
// GET /requests, submits new requests through POST /requests, and falls back
// to the bundled sample list (clearly flagged) whenever the live source fails.
//
// Success is only reported when the list reloaded from AWS after the POST
// actually contains the submitted request; a 200/success:true response alone
// is not treated as proof of creation.

export default function useShelterRequests() {
  const [requests, setRequests] = useState(SAMPLE_REQUESTS);
  const [isLoading, setIsLoading] = useState(true);
  const [isFallback, setIsFallback] = useState(false);
  const [listError, setListError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitMessage, setSubmitMessage] = useState(null);
  const [submitError, setSubmitError] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const payload = await fetchRequests();

        if (cancelled) return;
        setRequests(normalizeRequests(payload));
        setIsFallback(false);
        setListError(null);
      } catch (err) {
        if (cancelled) return;
        setRequests(SAMPLE_REQUESTS);
        setIsFallback(true);
        setListError(err.message);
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

  const submitRequest = useCallback(
    async (payload) => {
      setIsSubmitting(true);
      setSubmitError(null);
      setSubmitMessage(null);

      try {
        await createRequest(payload);

        // Reload the authoritative list straight from AWS after the POST.
        const listPayload = await fetchRequests();
        const rows = normalizeRequests(listPayload);
        setRequests(rows);
        setIsFallback(false);
        setListError(null);

        const itemType = payload.itemType.toLowerCase();
        const created = rows.some(
          (row) =>
            row.shelterId === payload.shelterId &&
            row.quantity === payload.quantity &&
            row.resourceType.toLowerCase().replace(/s$/, '') === itemType,
        );

        if (created) {
          setSubmitMessage(
            `Request created successfully for ${payload.shelterId} (${payload.quantity} ${payload.itemType.toLowerCase()}s).`,
          );
          return true;
        }

        setSubmitError(
          `The backend accepted the POST (${listPayload?.count ?? rows.length} requests returned), ` +
            'but the refreshed list does not contain the submitted request. ' +
            'No request was confirmed as created.',
        );
        return false;
      } catch (err) {
        setSubmitError(err.message);
        return false;
      } finally {
        setIsSubmitting(false);
      }
    },
    [],
  );

  return useMemo(
    () => ({
      requests,
      isLoading,
      isFallback,
      listError,
      isSubmitting,
      submitMessage,
      submitError,
      submitRequest,
      refresh,
    }),
    [
      requests,
      isLoading,
      isFallback,
      listError,
      isSubmitting,
      submitMessage,
      submitError,
      submitRequest,
      refresh,
    ],
  );
}
