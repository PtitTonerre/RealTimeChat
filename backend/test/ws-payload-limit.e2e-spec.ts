
import { Buffer } from 'node:buffer';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import WebSocket, { type RawData } from 'ws';
import { WS_MAX_PAYLOAD_BYTES } from '../src/config/websocket.config.js';
import { createTestApp } from './create-test-app.js';

import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

const ORIGIN = 'http://localhost:5173';

interface SocketEvent {
  event: string;
  data: unknown;
}

function decodeMessage(raw: RawData): string {
  if (Buffer.isBuffer(raw)) {
    return raw.toString('utf8');
  }

  if (Array.isArray(raw)) {
    return Buffer.concat(raw).toString('utf8');
  }

  return Buffer.from(raw).toString('utf8');
}

describe('WebSocket payload limit (e2e)', () => {
  let app: INestApplication;
  let wsUrl: string;

  const sockets: WebSocket[] = [];

  beforeAll(async () => {
    app = await createTestApp();

    await app.listen(0, '127.0.0.1');

    const address = app.getHttpServer().address() as
      | AddressInfo
      | null;

    if (!address) {
      throw new Error('Test server is not listening');
    }

    wsUrl = `ws://127.0.0.1:${address.port}/ws`;
  });

  afterAll(async () => {
    for (const socket of sockets) {
      socket.terminate();
    }

    if (app) {
      await app.close();
    }
  });

  async function connect(): Promise<WebSocket> {
    const socket = new WebSocket(wsUrl, {
      headers: {
        Origin: ORIGIN,
      },
    });

    sockets.push(socket);

    await once(socket, 'open');

    return socket;
  }

  it('accepts a normal WebSocket message', async () => {
    const socket = await connect();

    const receivedEvents: SocketEvent[] = [];

    socket.on('message', (raw: RawData) => {
      try {
        const payload = JSON.parse(
          decodeMessage(raw),
        ) as SocketEvent;

        receivedEvents.push(payload);
      } catch {
        // Ignore malformed messages during the test.
      }
    });

    socket.send(
      JSON.stringify({
        event: 'chat.join',
        data: 'general',
      }),
    );

    await vi.waitFor(
      () => {
        expect(
          receivedEvents.some(
            (payload) =>
              payload.event === 'chat.joined',
          ),
        ).toBe(true);
      },
      {
        timeout: 3000,
      },
    );

    expect(socket.readyState).toBe(
      WebSocket.OPEN,
    );
  });

  it('closes the connection when payload exceeds the limit', async () => {
    const socket = await connect();

    const payload = JSON.stringify({
      event: 'chat.message',
      data: 'X'.repeat(WS_MAX_PAYLOAD_BYTES),
    });

    const payloadSize = Buffer.byteLength(
      payload,
      'utf8',
    );

    expect(payloadSize).toBeGreaterThan(
      WS_MAX_PAYLOAD_BYTES,
    );

    const closed = once(socket, 'close');

    socket.send(payload);

    const [code] = await closed;

    expect(code).toBe(1009);
  });
});
