import { useEffect, useRef, useState } from 'react';
import type { DirectMessage } from '../types/direct-messages';
import type { ReplyPreview } from '../types/chat';
import type { PendingDirectMessage } from '../services/pending-direct-message-state';

import {
  failSendingMessages,
  removePendingMessage,
  setPendingStatus
} from '../services/pending-direct-message-state';

export type {
  DeliveryStatus,
  PendingDirectMessage,
} from '../services/pending-direct-message-state';

type Dispatcher = (message: PendingDirectMessage) => boolean;

interface ScopedPending {
  userId: string | null;
  items: PendingDirectMessage[];
}

const ACK_TIMEOUT_MS = 10_000;

export function usePendingDirectMessages(userId: string | null) {
  const [state, setState] = useState<ScopedPending>({
    userId: null,
    items: [],
  });

  const timers = useRef(
    new Map<string, ReturnType<typeof setTimeout>>(),
  );

  const activeUser = useRef(userId);

  useEffect(() => {
    activeUser.current = userId;
  }, [userId]);

  function clearTimer(id: string): void {
    const timer = timers.current.get(id);

    if (timer !== undefined) {
      clearTimeout(timer);
    }

    timers.current.delete(id);
  }

  function change(
    account: string,
    update: (
      items: PendingDirectMessage[],
    ) => PendingDirectMessage[],
  ): void {
    if (activeUser.current !== account) return;

    setState((previous) => ({
      userId: account,
      items: update(
        previous.userId === account ? previous.items : [],
      ),
    }));
  }

  useEffect(() => {
    const currentTimers = timers.current;

    return () => {
      for (const timer of currentTimers.values()) {
        clearTimeout(timer);
      }

      currentTimers.clear();
    };
  }, [userId]);

  function dispatch(
    account: string,
    message: PendingDirectMessage,
    send: Dispatcher,
  ): void {
    const id = message.clientMessageId;

    clearTimer(id);

    if (!send(message)) {
      change(account, (items) =>
        setPendingStatus(items, id, 'failed'),
      );
      return;
    }

    const timer = setTimeout(() => {
      timers.current.delete(id);

      change(account, (items) =>
        failSendingMessages(items, id),
      );
    }, ACK_TIMEOUT_MS);

    timers.current.set(id, timer);
  }

  function enqueue(
    conversationId: string,
    content: string,
    send: Dispatcher,
    replyToId?: string,
    replyTo?: ReplyPreview,
  ): boolean {
    if (!userId) return false;

    const message: PendingDirectMessage = {
      clientMessageId: crypto.randomUUID(),
      conversationId,
      content,
      status: 'sending',
      createdAt: new Date().toISOString(),
      ...(replyToId ? { replyToId } : {}),
      ...(replyTo ? { replyTo } : {}),
    };

    change(userId, (items) => [...items, message]);
    dispatch(userId, message, send);

    return true;
  }

  function retry(id: string, send: Dispatcher): void {
    if (!userId || state.userId !== userId) return;

    const message = state.items.find(
      (item) =>
        item.clientMessageId === id &&
        item.status === 'failed',
    );

    if (!message) return;

    change(userId, (items) =>
      setPendingStatus(items, id, 'sending'),
    );

    dispatch(userId, message, send);
  }

  function acknowledge(
    id: string | null,
    conversationId: string,
  ): void {
    if (!userId || !id) return;

    clearTimer(id);

    change(userId, (items) =>
      setPendingStatus(items, id, 'sent', conversationId),
    );
  }

  function confirm(message: DirectMessage): void {
    if (!userId || !message.clientMessageId) return;

    const id = message.clientMessageId;

    clearTimer(id);

    change(userId, (items) =>
      removePendingMessage(items, id),
    );
  }

  function fail(id: string | null): void {
    if (!userId || !id) return;

    clearTimer(id);

    change(userId, (items) =>
      failSendingMessages(items, id),
    );
  }

  function disconnected(): void {
    if (!userId) return;

    for (const id of timers.current.keys()) {
      clearTimer(id);
    }

    change(userId, (items) =>
      failSendingMessages(items),
    );
  }

  return {
    pendingDirectMessages:
      state.userId === userId ? state.items : [],
    enqueue,
    retry,
    acknowledge,
    confirm,
    fail,
    disconnected,
  };
}
