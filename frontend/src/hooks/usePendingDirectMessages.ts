import { useEffect, useRef, useState } from 'react';
import type { DirectMessage } from '../types/direct-messages';

export type DeliveryStatus = 'sending' | 'sent' | 'failed';

export interface PendingDirectMessage {
  clientMessageId: string;
  conversationId: string;
  content: string;
  status: DeliveryStatus;
  createdAt: string;
}

type Dispatcher = (message: PendingDirectMessage) => boolean;

interface ScopedPending {
  userId: string | null;
  items: PendingDirectMessage[];
}

const ACK_TIMEOUT_MS = 10000;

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
        previous.userId === account
          ? previous.items
          : [],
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
    clearTimer(message.clientMessageId);

    if (!send(message)) {
      change(account, (items) =>
        items.map((item) =>
          item.clientMessageId === message.clientMessageId
            ? { ...item, status: 'failed' }
            : item,
        ),
      );

      return;
    }

    const timer = setTimeout(() => {
      timers.current.delete(message.clientMessageId);

      change(account, (items) =>
        items.map((item) =>
          item.clientMessageId === message.clientMessageId &&
          item.status === 'sending'
            ? { ...item, status: 'failed' }
            : item,
        ),
      );
    }, ACK_TIMEOUT_MS);

    timers.current.set(message.clientMessageId, timer);
  }

  function enqueue(
    conversationId: string,
    content: string,
    send: Dispatcher,
  ): boolean {
    if (!userId) return false;

    const message: PendingDirectMessage = {
      clientMessageId: crypto.randomUUID(),
      conversationId,
      content,
      status: 'sending',
      createdAt: new Date().toISOString(),
    };

    change(userId, (items) => [...items, message]);

    dispatch(userId, message, send);

    return true;
  }

  function retry(
    id: string,
    send: Dispatcher,
  ): void {
    if (!userId || state.userId !== userId) return;

    const message = state.items.find(
      (item) => item.clientMessageId === id,
    );

    if (!message || message.status !== 'failed') {
      return;
    }

    change(userId, (items) =>
      items.map((item) =>
        item.clientMessageId === id
          ? { ...item, status: 'sending' }
          : item,
      ),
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
      items.map((item) =>
        item.clientMessageId === id &&
        item.conversationId === conversationId
          ? { ...item, status: 'sent' }
          : item,
      ),
    );
  }

  function confirm(message: DirectMessage): void {
    if (!userId || !message.clientMessageId) return;

    clearTimer(message.clientMessageId);

    change(userId, (items) =>
      items.filter(
        (item) =>
          item.clientMessageId !== message.clientMessageId,
      ),
    );
  }

  function fail(id: string | null): void {
    if (!userId || !id) return;

    clearTimer(id);

    change(userId, (items) =>
      items.map((item) =>
        item.clientMessageId === id &&
        item.status === 'sending'
          ? { ...item, status: 'failed' }
          : item,
      ),
    );
  }

  function disconnected(): void {
    if (!userId) return;

    for (const id of timers.current.keys()) {
      clearTimer(id);
    }

    change(userId, (items) =>
      items.map((item) =>
        item.status === 'sending'
          ? { ...item, status: 'failed' }
          : item,
      ),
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
