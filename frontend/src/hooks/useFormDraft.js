/* eslint-disable react-hooks/set-state-in-effect */
// frontend/src/hooks/useFormDraft.js
// Keeps a copy of an unfinished form in localStorage while the user types.

import { useCallback, useEffect, useRef, useState } from "react";

const readDraft = (key) => {
  try {
    const draft = JSON.parse(localStorage.getItem(key));
    return draft?.v === 1 && draft.data ? draft : null;
  } catch {
    return null;
  }
};

const removeDraft = (key) => {
  try {
    localStorage.removeItem(key);
  } catch {
    /* storage disabled */
  }
};

/**
 * @param storageKey   one key per user + team, or null when no team is open
 * @param data         memoized snapshot of everything to restore
 * @param hasContent   false for a blank form (nothing is stored)
 * @param enabled      false while the report is locked or already submitted
 * @param onRestore    receives the saved snapshot
 * @param onEmpty      called when this key has no draft (clear the old state)
 * @param incomingRef  set to { id, updatedAt } when a server report is being
 *                     opened; the local copy wins only if it is newer
 */
export function useFormDraft({
  storageKey,
  data,
  hasContent,
  enabled,
  onRestore,
  onEmpty,
  incomingRef,
}) {
  const [readyKey, setReadyKey] = useState(null);
  const [savedAt, setSavedAt] = useState(null);
  const pending = useRef(null);
  const handlers = useRef({});

  useEffect(() => {
    handlers.current = { onRestore, onEmpty };
  });

  const flush = useCallback(() => {
    const item = pending.current;
    if (!item) return;
    pending.current = null;
    const now = Date.now();
    const put = (value) =>
      localStorage.setItem(
        item.key,
        JSON.stringify({ v: 1, savedAt: now, data: value }),
      );
    try {
      put(item.data);
    } catch {
      // Storage is probably full: keep the text, leave out signature images.
      try {
        put({
          ...item.data,
          signatureMap: {},
          form: { ...item.data.form, signatures: [""] },
        });
      } catch {
        return;
      }
    }
    setSavedAt(now);
  }, []);

  // Restore when the user or team changes.
  useEffect(() => {
    flush();
    if (!storageKey) {
      setReadyKey(null);
      return;
    }
    const draft = readDraft(storageKey);
    const incoming = incomingRef?.current;
    if (incomingRef) incomingRef.current = null;

    const useLocal =
      draft &&
      (!incoming ||
        (draft.data.reportId === incoming.id &&
          draft.savedAt > incoming.updatedAt));

    if (useLocal) handlers.current.onRestore(draft.data);
    else if (!incoming) handlers.current.onEmpty();

    setSavedAt(useLocal ? draft.savedAt : null);
    setReadyKey(storageKey);
  }, [storageKey, incomingRef, flush]);

  // Save shortly after each change. readyKey stops the previous team's
  // state from being written under the new team's key.
  useEffect(() => {
    if (!enabled || !storageKey || readyKey !== storageKey) return;
    if (!hasContent) {
      pending.current = null;
      removeDraft(storageKey);
      setSavedAt(null);
      return;
    }
    pending.current = { key: storageKey, data };
    const timer = setTimeout(flush, 400);
    return () => clearTimeout(timer);
  }, [data, hasContent, enabled, storageKey, readyKey, flush]);

  // Write immediately on refresh, tab close, app switch or page change.
  useEffect(() => {
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", flush);
      flush();
    };
  }, [flush]);

  const clearDraft = useCallback(() => {
    pending.current = null;
    if (storageKey) removeDraft(storageKey);
    setSavedAt(null);
  }, [storageKey]);
  return { draftSavedAt: savedAt, clearDraft };
}
