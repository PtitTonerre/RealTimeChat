// @vitest-environment jsdom

import {
  act,
  cleanup,
  renderHook,
} from '@testing-library/react';

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import {
  usePendingDirectMessages,
} from '../../src/hooks/usePendingDirectMessages';

const CLIENT_MESSAGE_ID =
  '8c5a9510-5ef9-47fd-95c3-f165ead5e405';

const CONVERSATION_ID = 'conversation-1';

describe('usePendingDirectMessages', () => {
  beforeEach(() => {
    vi.useFakeTimers();

    vi.stubGlobal('crypto', {
      randomUUID: vi.fn(() => CLIENT_MESSAGE_ID),
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('creates a unique client message ID when enqueueing', () => {
    const send = vi.fn(() => true);

    const { result } = renderHook(() =>
      usePendingDirectMessages('alice'),
    );

    act(() => {
      result.current.enqueue(
        CONVERSATION_ID,
        'Hello Bob!',
        send,
      );
    });

    expect(crypto.randomUUID).toHaveBeenCalledOnce();

    expect(result.current.pendingDirectMessages)
      .toHaveLength(1);

    expect(result.current.pendingDirectMessages[0])
      .toMatchObject({
        clientMessageId: CLIENT_MESSAGE_ID,
        conversationId: CONVERSATION_ID,
        content: 'Hello Bob!',
        status: 'sending',
      });

    expect(send).toHaveBeenCalledOnce();

    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        clientMessageId: CLIENT_MESSAGE_ID,
        content: 'Hello Bob!',
      }),
    );
  });

  it('reuses the same ID when retrying a failed message', () => {
    const send = vi.fn()
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);

    const { result } = renderHook(() =>
      usePendingDirectMessages('alice'),
    );

    act(() => {
      result.current.enqueue(
        CONVERSATION_ID,
        'Retry this message',
        send,
      );
    });

    expect(result.current.pendingDirectMessages[0].status)
      .toBe('failed');

    const originalId =
      result.current.pendingDirectMessages[0].clientMessageId;

    act(() => {
      result.current.retry(originalId, send);
    });

    expect(send).toHaveBeenCalledTimes(2);

    expect(send.mock.calls[0][0].clientMessageId)
      .toBe(originalId);

    expect(send.mock.calls[1][0].clientMessageId)
      .toBe(originalId);

    expect(crypto.randomUUID).toHaveBeenCalledOnce();

    expect(result.current.pendingDirectMessages[0].status)
      .toBe('sending');
  });

  it('marks a message as sent after an acknowledgment', () => {
    const send = vi.fn(() => true);

    const { result } = renderHook(() =>
      usePendingDirectMessages('alice'),
    );

    act(() => {
      result.current.enqueue(
        CONVERSATION_ID,
        'Hello Bob!',
        send,
      );
    });

    act(() => {
      result.current.acknowledge(
        CLIENT_MESSAGE_ID,
        CONVERSATION_ID,
      );
    });

    expect(result.current.pendingDirectMessages[0].status)
      .toBe('sent');

    act(() => {
      vi.advanceTimersByTime(15000);
    });

    // An acknowledged message must never time out.
    expect(result.current.pendingDirectMessages[0].status)
      .toBe('sent');
  });

  it('marks a message as failed after the acknowledgment timeout', () => {
    const send = vi.fn(() => true);

    const { result } = renderHook(() =>
      usePendingDirectMessages('alice'),
    );

    act(() => {
      result.current.enqueue(
        CONVERSATION_ID,
        'Timeout message',
        send,
      );
    });

    act(() => {
      vi.advanceTimersByTime(9999);
    });

    expect(result.current.pendingDirectMessages[0].status)
      .toBe('sending');

    act(() => {
      vi.advanceTimersByTime(1);
    });

    expect(result.current.pendingDirectMessages[0].status)
      .toBe('failed');

    // Timeout must not automatically resend the message.
    expect(send).toHaveBeenCalledOnce();
  });

  it('marks a message as failed when sending is impossible', () => {
    const send = vi.fn(() => false);

    const { result } = renderHook(() =>
      usePendingDirectMessages('alice'),
    );

    act(() => {
      result.current.enqueue(
        CONVERSATION_ID,
        'Offline message',
        send,
      );
    });

    expect(result.current.pendingDirectMessages[0])
      .toMatchObject({
        clientMessageId: CLIENT_MESSAGE_ID,
        status: 'failed',
      });

    expect(send).toHaveBeenCalledOnce();
  });

  it('accepts a late acknowledgment after a timeout', () => {
    const send = vi.fn(() => true);

    const { result } = renderHook(() =>
      usePendingDirectMessages('alice'),
    );

    act(() => {
      result.current.enqueue(
        CONVERSATION_ID,
        'Delayed acknowledgment',
        send,
      );
    });

    act(() => {
      vi.advanceTimersByTime(10000);
    });

    expect(result.current.pendingDirectMessages[0].status)
      .toBe('failed');

    // The backend eventually confirms the original message.
    act(() => {
      result.current.acknowledge(
        CLIENT_MESSAGE_ID,
        CONVERSATION_ID,
      );
    });

    expect(result.current.pendingDirectMessages[0].status)
      .toBe('sent');

    expect(send).toHaveBeenCalledOnce();
  });

  it('removes a pending message when the saved message arrives', () => {
    const send = vi.fn(() => true);

    const { result } = renderHook(() =>
      usePendingDirectMessages('alice'),
    );

    act(() => {
      result.current.enqueue(
        CONVERSATION_ID,
        'Confirmed message',
        send,
      );
    });

    expect(result.current.pendingDirectMessages)
      .toHaveLength(1);

    act(() => {
      result.current.confirm({
        id: 'server-message-1',
        conversationId: CONVERSATION_ID,
        clientMessageId: CLIENT_MESSAGE_ID,
        content: 'Confirmed message',
        sentAt: new Date().toISOString(),
        sender: {
          id: 'alice',
          username: 'Alice',
        },
      });
    });

    expect(result.current.pendingDirectMessages)
      .toHaveLength(0);

    act(() => {
      vi.advanceTimersByTime(15000);
    });

    // A confirmed message must not reappear after timeout.
    expect(result.current.pendingDirectMessages)
      .toHaveLength(0);
  });

  it('isolates pending messages when switching accounts', () => {
    const send = vi.fn(() => true);

    const { result, rerender } = renderHook(
      ({ userId }: { userId: string | null }) =>
        usePendingDirectMessages(userId),
      {
        initialProps: {
          userId: 'alice' as string | null,
        },
      },
    );

    act(() => {
      result.current.enqueue(
        CONVERSATION_ID,
        'Alice private message',
        send,
      );
    });

    expect(result.current.pendingDirectMessages)
      .toHaveLength(1);

    // Switch to another authenticated account.
    rerender({ userId: 'bob' });

    expect(result.current.pendingDirectMessages)
      .toHaveLength(0);

    act(() => {
      vi.advanceTimersByTime(15000);
    });

    expect(result.current.pendingDirectMessages)
      .toHaveLength(0);

    // The previous account's pending message must stay hidden.
    rerender({ userId: null });

    expect(result.current.pendingDirectMessages)
      .toHaveLength(0);
  });
});
