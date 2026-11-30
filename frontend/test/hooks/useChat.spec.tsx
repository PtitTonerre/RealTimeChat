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

import type { ChatSocketHandlers } from '../../src/services/chat-socket';
import { useChat } from '../../src/hooks/useChat';

const CLIENT_MESSAGE_ID =
  '8c5a9510-5ef9-47fd-95c3-f165ead5e405';

const CONVERSATION_ID = 'conversation-1';

interface MockConnection {
  handlers: ChatSocketHandlers;
  send: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

const connections: MockConnection[] = [];

// Replace only the WebSocket transport.
// The React hooks remain real.
vi.mock('../../src/services/chat-socket', () => ({
  createChatSocket: vi.fn(
    (_url: string, handlers: ChatSocketHandlers) => {
      const connection: MockConnection = {
        handlers,
        send: vi.fn(() => true),
        stop: vi.fn(),
      };

      connections.push(connection);

      return connection;
    },
  ),
}));

function getConnection(index = 0): MockConnection {
  const connection = connections[index];

  if (!connection) {
    throw new Error(
      `Missing mock connection at index ${index}`,
    );
  }

  return connection;
}

function emit(
  connection: MockConnection,
  event: string,
  data: unknown,
): void {
  connection.handlers.onMessage(
    JSON.stringify({ event, data }),
  );
}

function authenticate(
  connection: MockConnection,
  id = 'alice',
): void {
  act(() => {
    connection.handlers.onOpen();

    emit(connection, 'chat.identity', {
      id,
      username: id,
    });
  });
}

function createSavedMessage(
  clientMessageId: string = CLIENT_MESSAGE_ID,
) {
  return {
    id: 'server-message-1',
    conversationId: CONVERSATION_ID,
    clientMessageId,
    content: 'Hello Charlie!',
    sentAt: new Date().toISOString(),
    sender: {
      id: 'alice',
      username: 'Alice',
    },
  };
}

describe('useChat - direct message delivery', () => {
  beforeEach(() => {
    vi.useFakeTimers();

    connections.length = 0;

    vi.stubGlobal('crypto', {
      randomUUID: vi.fn(() => CLIENT_MESSAGE_ID),
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('sends direct messages with a client UUID', () => {
    const onSessionInvalid = vi.fn();

    const { result } = renderHook(() =>
      useChat('alice', false, onSessionInvalid),
    );

    const connection = getConnection();

    authenticate(connection);

    act(() => {
      expect(
        result.current.sendDirectMessage(
          CONVERSATION_ID,
          '  Hello Charlie!  ',
        ),
      ).toBe(true);
    });

    expect(connection.send).toHaveBeenCalledWith(
      'dm.send',
      {
        conversationId: CONVERSATION_ID,
        content: 'Hello Charlie!',
        clientMessageId: CLIENT_MESSAGE_ID,
      },
    );

    expect(result.current.pendingDirectMessages)
      .toHaveLength(1);

    expect(result.current.pendingDirectMessages[0])
      .toMatchObject({
        clientMessageId: CLIENT_MESSAGE_ID,
        content: 'Hello Charlie!',
        status: 'sending',
      });
  });

  it('marks a message as sent when dm.ack arrives', () => {
    const onSessionInvalid = vi.fn();

    const { result } = renderHook(() =>
      useChat('alice', false, onSessionInvalid),
    );

    const connection = getConnection();

    authenticate(connection);

    act(() => {
      result.current.sendDirectMessage(
        CONVERSATION_ID,
        'Hello Charlie!',
      );
    });

    act(() => {
      emit(connection, 'dm.ack', {
        clientMessageId: CLIENT_MESSAGE_ID,
        conversationId: CONVERSATION_ID,
        messageId: 'server-message-1',
      });
    });

    expect(result.current.pendingDirectMessages[0].status)
      .toBe('sent');

    act(() => {
      vi.advanceTimersByTime(15000);
    });

    expect(result.current.pendingDirectMessages[0].status)
      .toBe('sent');

    // An acknowledgment must not recreate the socket.
    expect(connections).toHaveLength(1);
  });

  it('confirms saved messages without visual duplicates', () => {
    const onSessionInvalid = vi.fn();

    const { result } = renderHook(() =>
      useChat('alice', false, onSessionInvalid),
    );

    const connection = getConnection();

    authenticate(connection);

    act(() => {
      result.current.sendDirectMessage(
        CONVERSATION_ID,
        'Hello Charlie!',
      );
    });

    const savedMessage = createSavedMessage();

    act(() => {
      emit(connection, 'dm.message', savedMessage);
    });

    expect(result.current.pendingDirectMessages)
      .toHaveLength(0);

    expect(result.current.directMessages)
      .toHaveLength(1);

    // The server can resend a previously received event.
    act(() => {
      emit(connection, 'dm.message', savedMessage);
    });

    expect(result.current.directMessages)
      .toHaveLength(1);

    expect(result.current.directMessages[0].id)
      .toBe('server-message-1');
  });

  it('retries after disconnection using the same UUID', () => {
    const onSessionInvalid = vi.fn();

    const { result } = renderHook(() =>
      useChat('alice', false, onSessionInvalid),
    );

    const connection = getConnection();

    authenticate(connection);

    act(() => {
      result.current.sendDirectMessage(
        CONVERSATION_ID,
        'Hello Charlie!',
      );
    });

    expect(result.current.pendingDirectMessages[0].status)
      .toBe('sending');

    act(() => {
      connection.handlers.onClose();
    });

    expect(result.current.pendingDirectMessages[0].status)
      .toBe('failed');

    // Simulate the transport reconnecting and authenticating.
    authenticate(connection);

    act(() => {
      result.current.retryDirectMessage(
        CLIENT_MESSAGE_ID,
      );
    });

    const dmCalls = connection.send.mock.calls.filter(
      ([event]) => event === 'dm.send',
    );

    expect(dmCalls).toHaveLength(2);

    expect(dmCalls[0][1].clientMessageId)
      .toBe(CLIENT_MESSAGE_ID);

    expect(dmCalls[1][1].clientMessageId)
      .toBe(CLIENT_MESSAGE_ID);

    expect(crypto.randomUUID).toHaveBeenCalledOnce();

    expect(result.current.pendingDirectMessages[0].status)
      .toBe('sending');
  });

  it('marks the correct message as failed after dm.error', () => {
    const onSessionInvalid = vi.fn();

    const { result } = renderHook(() =>
      useChat('alice', false, onSessionInvalid),
    );

    const connection = getConnection();

    authenticate(connection);

    act(() => {
      result.current.sendDirectMessage(
        CONVERSATION_ID,
        'Hello Charlie!',
      );
    });

    act(() => {
      emit(connection, 'dm.error', {
        message: 'Could not send private message',
        clientMessageId: CLIENT_MESSAGE_ID,
      });
    });

    expect(result.current.pendingDirectMessages[0].status)
      .toBe('failed');

    expect(result.current.directError)
      .toBe('Could not send private message');
  });

  it('isolates pending messages when the account changes', () => {
    const onSessionInvalid = vi.fn();

    const { result, rerender } = renderHook(
      ({ userId }: { userId: string | null }) =>
        useChat(
          userId,
          false,
          onSessionInvalid,
        ),
      {
        initialProps: {
          userId: 'alice' as string | null,
        },
      },
    );

    const aliceConnection = getConnection();

    authenticate(aliceConnection, 'alice');

    act(() => {
      result.current.sendDirectMessage(
        CONVERSATION_ID,
        'Alice private message',
      );
    });

    expect(result.current.pendingDirectMessages)
      .toHaveLength(1);

    // Change authenticated account.
    rerender({ userId: 'bob' });

    expect(result.current.pendingDirectMessages)
      .toHaveLength(0);

    expect(result.current.directMessages)
      .toHaveLength(0);

    expect(aliceConnection.stop)
      .toHaveBeenCalled();

    const bobConnection = getConnection(1);

    authenticate(bobConnection, 'bob');

    expect(result.current.identity?.id)
      .toBe('bob');

    expect(result.current.pendingDirectMessages)
      .toHaveLength(0);

    expect(result.current.directMessages)
      .toHaveLength(0);
  });
});
