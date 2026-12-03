import { Buffer } from 'node:buffer';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import WebSocket from 'ws';
import { createTestApp } from '../create-test-app.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';

export const ORIGIN = 'http://localhost:5173';

export interface TestAccount {
  id: string;
  cookie: string;
}

export interface SocketEvent {
  event: string;
  data: unknown;
}

export interface TestSocket {
  socket: WebSocket;
  events: SocketEvent[];
}

export interface DmTestContext {
  app: INestApplication;
  alice: TestAccount;
  bob: TestAccount;
  charlie: TestAccount;
  conversationId: string;
  cleanup(): Promise<void>;
}

export async function createDmTestContext(
  seedMessage = false,
): Promise<DmTestContext> {
  const app = await createTestApp();
  const createdUserIds: string[] = [];

  async function createAccount(
    prefix: string,
  ): Promise<TestAccount> {
    const suffix = randomUUID()
      .replaceAll('-', '')
      .slice(0, 12);

    const credentials = {
      username: `${prefix}${suffix}`,
      email: `${prefix}-${suffix}@example.invalid`,
      password: 'TestPassword12345!',
    };

    const registration = await request(app.getHttpServer())
      .post('/auth/register')
      .send(credentials)
      .expect(201);

    const id = registration.body.id as string;
    createdUserIds.push(id);

    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: credentials.email,
        password: credentials.password,
      })
      .expect(200);

    const cookies = login.headers['set-cookie'];

    const cookie = (
      Array.isArray(cookies) ? cookies : [cookies]
    )
      .find(
        (value): value is string =>
          typeof value === 'string' &&
          value.startsWith('rtc_session='),
      )
      ?.split(';')[0];

    if (!cookie) {
      throw new Error('Session cookie missing');
    }

    return { id, cookie };
  }

  async function cleanup(): Promise<void> {
    try {
      if (createdUserIds.length > 0) {
        const prisma = app.get(PrismaService);

        await prisma.user.deleteMany({
          where: {
            id: { in: createdUserIds },
          },
        });
      }
    } finally {
      await app.close();
    }
  }

  try {
    const alice = await createAccount('alice');
    const bob = await createAccount('bob');
    const charlie = await createAccount('charlie');

    const conversation = await request(app.getHttpServer())
      .post('/dm/conversations')
      .set('Cookie', alice.cookie)
      .set('Origin', ORIGIN)
      .send({
        otherUserId: charlie.id,
      })
      .expect(201);

    const conversationId = conversation.body.id as string;

    if (seedMessage) {
      await request(app.getHttpServer())
        .post(`/dm/conversations/${conversationId}/messages`)
        .set('Cookie', alice.cookie)
        .set('Origin', ORIGIN)
        .send({
          content: 'Private message from Alice',
        })
        .expect(201);
    }

    return {
      app,
      alice,
      bob,
      charlie,
      conversationId,
      cleanup,
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

export async function connectTestSocket(
  app: INestApplication,
  cookie: string,
): Promise<TestSocket> {
  const address = app.getHttpServer().address() as AddressInfo;

  if (!address || typeof address === 'string') {
    throw new Error('Test server is not listening');
  }

  const socket = new WebSocket(
    `ws://127.0.0.1:${address.port}/ws`,
    {
      headers: {
        Origin: ORIGIN,
        Cookie: cookie,
      },
    },
  );

  const events: SocketEvent[] = [];

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        cleanupListeners();
        reject(new Error('WebSocket connection timeout'));
      }, 3000);

      function cleanupListeners() {
        clearTimeout(timeout);
        socket.off('error', onError);
        socket.off('close', onClose);
      }

      function onError(error: Error) {
        cleanupListeners();
        reject(error);
      }

      function onClose() {
        cleanupListeners();
        reject(new Error('WebSocket closed before ready'));
      }

      socket.on('error', onError);
      socket.once('close', onClose);

      socket.on('message', (raw) => {
        let payload: SocketEvent;

        try {
          const text = Buffer.isBuffer(raw)
            ? raw.toString('utf8')
            : Array.isArray(raw)
              ? Buffer.concat(raw).toString('utf8')
              : Buffer.from(raw).toString('utf8');

          payload = JSON.parse(text) as SocketEvent;
        } catch {
          return;
        }

        events.push(payload);

        if (payload.event === 'connected') {
          cleanupListeners();
          resolve();
        }
      });
    });

    return { socket, events };
  } catch (error) {
    socket.terminate();
    throw error;
  }
}
