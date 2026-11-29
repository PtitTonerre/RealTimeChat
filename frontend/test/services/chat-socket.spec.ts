import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import {
  createChatSocket,
  type ChatSocketHandlers,
} from '../../src/services/chat-socket';

const URL = 'ws://localhost:3000/ws';

class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 3;

  static instances: MockWebSocket[] = [];

  readyState = MockWebSocket.CONNECTING;

  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: (() => void) | null = null;

  send = vi.fn();

  close = vi.fn(() => {
    this.disconnect(1000, '');
  });

  constructor(readonly url: string) {
    MockWebSocket.instances.push(this);
  }

  open(): void {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.();
  }

  receive(data: string): void {
    this.onmessage?.({
      data,
    } as MessageEvent);
  }

  disconnect(code = 1006, reason = ''): void {
    this.readyState = MockWebSocket.CLOSED;

    this.onclose?.({
      code,
      reason,
    } as CloseEvent);
  }

  fail(): void {
    this.onerror?.();
  }
}

function createHandlers(): ChatSocketHandlers {
  return {
    onOpen: vi.fn(),
    onMessage: vi.fn(),
    onClose: vi.fn(),
    onRetry: vi.fn(),
    onRejected: vi.fn(),
  };
}

function getSocket(index: number): MockWebSocket {
  const socket = MockWebSocket.instances[index];

  if (!socket) {
    throw new Error(`Missing mock WebSocket ${index}`);
  }

  return socket;
}

describe('createChatSocket', () => {
  beforeEach(() => {
    vi.useFakeTimers();

    MockWebSocket.instances = [];

    vi.stubGlobal('WebSocket', MockWebSocket);
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('connects successfully and receives messages', () => {
    const handlers = createHandlers();

    const client = createChatSocket(URL, handlers);

    const socket = getSocket(0);

    expect(socket.url).toBe(URL);
    expect(MockWebSocket.instances).toHaveLength(1);

    socket.open();

    expect(handlers.onOpen).toHaveBeenCalledOnce();

    socket.receive(
      JSON.stringify({
        event: 'chat.message',
        data: { content: 'Hello!' },
      }),
    );

    expect(handlers.onMessage).toHaveBeenCalledWith(
      JSON.stringify({
        event: 'chat.message',
        data: { content: 'Hello!' },
      }),
    );

    client.stop();
  });

  it('sends messages only when connected', () => {
    const handlers = createHandlers();

    const client = createChatSocket(URL, handlers);
    const socket = getSocket(0);

    expect(
      client.send('chat.message', {
        content: 'Hello!',
      }),
    ).toBe(false);

    socket.open();

    expect(
      client.send('chat.message', {
        content: 'Hello!',
      }),
    ).toBe(true);

    expect(socket.send).toHaveBeenCalledWith(
      JSON.stringify({
        event: 'chat.message',
        data: {
          content: 'Hello!',
        },
      }),
    );

    socket.disconnect();

    expect(
      client.send('chat.message', {
        content: 'Offline message',
      }),
    ).toBe(false);

    client.stop();
  });

  it('reconnects with exponential backoff', () => {
    const handlers = createHandlers();

    const client = createChatSocket(URL, handlers, {
      baseDelayMs: 1000,
      maxDelayMs: 10000,
    });

    const first = getSocket(0);
    first.disconnect();

    expect(handlers.onRetry).toHaveBeenCalledWith(1000);

    vi.advanceTimersByTime(1000);

    expect(MockWebSocket.instances).toHaveLength(2);

    const second = getSocket(1);
    second.disconnect();

    expect(handlers.onRetry).toHaveBeenLastCalledWith(2000);

    vi.advanceTimersByTime(2000);

    expect(MockWebSocket.instances).toHaveLength(3);

    const third = getSocket(2);
    third.open();

    expect(handlers.onOpen).toHaveBeenCalledOnce();

    // A successful connection resets the retry delay.
    third.disconnect();

    expect(handlers.onRetry).toHaveBeenLastCalledWith(1000);

    client.stop();
  });

  it('retries when connection establishment times out', () => {
    const handlers = createHandlers();

    const client = createChatSocket(URL, handlers, {
      connectTimeoutMs: 8000,
      baseDelayMs: 1000,
    });

    const socket = getSocket(0);

    expect(socket.readyState).toBe(
      MockWebSocket.CONNECTING,
    );

    vi.advanceTimersByTime(7999);

    expect(socket.close).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);

    expect(socket.close).toHaveBeenCalledOnce();

    expect(handlers.onClose).toHaveBeenCalledOnce();
    expect(handlers.onRetry).toHaveBeenCalledWith(1000);

    vi.advanceTimersByTime(1000);

    expect(MockWebSocket.instances).toHaveLength(2);

    client.stop();
  });

  it('stops reconnecting when the session is rejected', () => {
    const handlers = createHandlers();

    const client = createChatSocket(URL, handlers);
    const socket = getSocket(0);

    socket.disconnect(1008, 'Session expired');

    expect(handlers.onRejected).toHaveBeenCalledWith(
      'Session expired',
    );

    expect(handlers.onClose).toHaveBeenCalledOnce();

    expect(handlers.onRetry).not.toHaveBeenCalled();

    vi.advanceTimersByTime(60000);

    expect(MockWebSocket.instances).toHaveLength(1);

    client.stop();
  });

  it('cancels pending retries when stopped', () => {
    const handlers = createHandlers();

    const client = createChatSocket(URL, handlers);
    const socket = getSocket(0);

    socket.disconnect();

    expect(handlers.onRetry).toHaveBeenCalledOnce();

    client.stop();

    vi.advanceTimersByTime(60000);

    expect(MockWebSocket.instances).toHaveLength(1);
  });

  it('ignores events from obsolete connections', () => {
    const handlers = createHandlers();

    const client = createChatSocket(URL, handlers, {
      baseDelayMs: 1000,
    });

    const oldSocket = getSocket(0);

    oldSocket.disconnect();

    vi.advanceTimersByTime(1000);

    const newSocket = getSocket(1);
    newSocket.open();

    vi.mocked(handlers.onMessage).mockClear();

    oldSocket.receive(
      JSON.stringify({
        event: 'chat.message',
        data: { content: 'Old message' },
      }),
    );

    expect(handlers.onMessage).not.toHaveBeenCalled();

    newSocket.receive(
      JSON.stringify({
        event: 'chat.message',
        data: { content: 'New message' },
      }),
    );

    expect(handlers.onMessage).toHaveBeenCalledOnce();

    client.stop();
  });
});
