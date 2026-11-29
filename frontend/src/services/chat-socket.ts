export interface ChatSocketHandlers {
  onOpen: () => void;
  onMessage: (raw: string) => void;
  onClose: () => void;
  onRetry: (delayMs: number) => void;
  onRejected: (reason: string) => void;
}

interface ChatSocketOptions {
  baseDelayMs?: number;
  maxDelayMs?: number;
  connectTimeoutMs?: number;
}

export function createChatSocket(
  url: string,
  handlers: ChatSocketHandlers,
  options: ChatSocketOptions = {},
) {
  const baseDelay = options.baseDelayMs ?? 1000;
  const maxDelay = options.maxDelayMs ?? 10000;
  const connectTimeout = options.connectTimeoutMs ?? 8000;

  let socket: WebSocket | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let connectionTimer: ReturnType<typeof setTimeout> | null = null;

  let attempts = 0;
  let stopped = false;

  function clearConnectionTimer(): void {
    if (connectionTimer !== null) {
      clearTimeout(connectionTimer);
      connectionTimer = null;
    }
  }

  function scheduleRetry(): void {
    if (stopped || retryTimer !== null) return;

    const delay = Math.min(
      maxDelay,
      baseDelay * 2 ** Math.min(attempts, 8),
    );

    attempts += 1;
    handlers.onRetry(delay);

    retryTimer = setTimeout(() => {
      retryTimer = null;
      connect();
    }, delay);
  }

  function connect(): void {
    if (stopped || socket !== null) return;

    let current: WebSocket;

    try {
      current = new WebSocket(url);
    } catch {
      handlers.onClose();
      scheduleRetry();
      return;
    }

    socket = current;

    connectionTimer = setTimeout(() => {
      if (
        stopped ||
        socket !== current ||
        current.readyState !== WebSocket.CONNECTING
      ) {
        return;
      }

      socket = null;
      clearConnectionTimer();

      current.close();

      handlers.onClose();
      scheduleRetry();
    }, connectTimeout);

    current.onopen = () => {
      if (stopped || socket !== current) return;

      clearConnectionTimer();

      attempts = 0;
      handlers.onOpen();
    };

    current.onmessage = (event: MessageEvent) => {
      if (stopped || socket !== current) return;

      if (typeof event.data === 'string') {
        handlers.onMessage(event.data);
      }
    };

    current.onclose = (event: CloseEvent) => {
      if (stopped || socket !== current) return;

      clearConnectionTimer();
      socket = null;

      handlers.onClose();

      // Do not reconnect when the server rejects the session.
      if (event.code === 1008) {
        stopped = true;
        handlers.onRejected(event.reason);
        return;
      }

      scheduleRetry();
    };

    current.onerror = () => {
      if (stopped || socket !== current) return;

      // Closing will trigger onclose and the retry logic.
      current.close();
    };
  }

  connect();

  return {
    send(event: string, data: unknown): boolean {
      if (
        stopped ||
        !socket ||
        socket.readyState !== WebSocket.OPEN
      ) {
        return false;
      }

      try {
        socket.send(JSON.stringify({ event, data }));
        return true;
      } catch {
        return false;
      }
    },

    stop(): void {
      if (stopped) return;

      stopped = true;

      clearConnectionTimer();

      if (retryTimer !== null) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }

      const current = socket;
      socket = null;

      current?.close();
    },
  };
}
