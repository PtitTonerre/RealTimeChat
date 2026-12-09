import { useEffect, useMemo, useRef, useState } from 'react';
import type { DirectMessage } from '../types/direct-messages';
import { getMessages } from '../services/direct-messages';
import type { DirectMessageHistoryPage } from '../services/direct-message-state';
import {
  mergeDirectMessages,
  mergeLatestHistoryPage,
  mergeOlderHistoryPage,
} from '../services/direct-message-state';

interface HistoryError {
  conversationId: string;
  message: string;
}

interface OlderRequest {
  conversationId: string;
  controller: AbortController;
}

export function useDirectMessageHistory(
  conversationId: string | null,
  incoming: DirectMessage[],
  connected: boolean,
) {
  const [page, setPage] =
    useState<DirectMessageHistoryPage | null>(null);

  const [historyError, setHistoryError] =
    useState<HistoryError | null>(null);

  const [olderError, setOlderError] =
    useState<HistoryError | null>(null);

  const [loadingOlderRequest, setLoadingOlderRequest] =
    useState<OlderRequest | null>(null);

  const olderRequest = useRef<AbortController | null>(null);

  // Fetch the latest page on selection and reconnection.
  useEffect(() => {
    if (!conversationId || !connected) return;

    const controller = new AbortController();

    void getMessages(
      conversationId,
      undefined,
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) return;

        setPage((previous) =>
          mergeLatestHistoryPage(
            previous,
            conversationId,
            result,
          ),
        );

        setHistoryError(null);
        setOlderError(null);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setHistoryError({
            conversationId,
            message: 'Could not load messages.',
          });
        }
      });

    return () => {
      controller.abort();
      olderRequest.current?.abort();
      olderRequest.current = null;
    };
  }, [conversationId, connected]);

  // Never expose another conversation's history.
  const current =
    page?.conversationId === conversationId
      ? page
      : null;

  const messages = useMemo(() => {
    if (!conversationId) return [];

    return mergeDirectMessages(
      current?.messages ?? [],
      incoming.filter(
        (message) =>
          message.conversationId === conversationId,
      ),
    );
  }, [conversationId, current, incoming]);

  async function loadOlder(): Promise<void> {
    if (
      !connected ||
      !conversationId ||
      !current?.nextCursor ||
      olderRequest.current
    ) {
      return;
    }

    const id = conversationId;
    const cursor = current.nextCursor;
    const controller = new AbortController();

    olderRequest.current = controller;

    setLoadingOlderRequest({
      conversationId: id,
      controller,
    });
    setOlderError(null);

    try {
      const result = await getMessages(
        id,
        cursor,
        controller.signal,
      );

      if (controller.signal.aborted) return;

      setPage((previous) =>
        mergeOlderHistoryPage(
          previous,
          id,
          cursor,
          result,
        ),
      );
    } catch {
      if (!controller.signal.aborted) {
        setOlderError({
          conversationId: id,
          message: 'Could not load older messages.',
        });
      }
    } finally {
      if (olderRequest.current === controller) {
        olderRequest.current = null;
      }

      setLoadingOlderRequest((previous) =>
        previous?.controller === controller
          ? null
          : previous,
      );
    }
  }

  const error =
    !connected && conversationId && !current
      ? 'Offline: messages unavailable until reconnection.'
      : [historyError, olderError].find(
          (item) => item?.conversationId === conversationId,
        )?.message ?? '';

  return {
    messages,
    cursor: current?.nextCursor ?? null,
    loading: Boolean(
      conversationId &&
      connected &&
      !current &&
      historyError?.conversationId !== conversationId,
    ),
    loadingOlder:
      loadingOlderRequest?.conversationId === conversationId,
    error,
    loadOlder,
  };
}
