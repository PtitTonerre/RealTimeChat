import request from 'supertest';

import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import {
  connectTestSocket,
  createDmTestContext,
  ORIGIN,
  type DmTestContext,
  type TestSocket,
} from './helpers/dm-test.helpers.js';

describe('Direct messages - realtime (e2e)', () => {
  let ctx: DmTestContext;

  const sockets: TestSocket[] = [];

  beforeAll(async () => {
    ctx = await createDmTestContext();
    await ctx.app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    for (const { socket } of sockets) {
      socket.terminate();
    }

    if (ctx) {
      await ctx.cleanup();
    }
  });

  async function connect(cookie: string): Promise<TestSocket> {
    const client = await connectTestSocket(ctx.app, cookie);
    sockets.push(client);
    return client;
  }

  it('broadcasts HTTP messages over WebSocket', async () => {
    const charlie = await connect(ctx.charlie.cookie);

    const response = await request(ctx.app.getHttpServer())
      .post(`/dm/conversations/${ctx.conversationId}/messages`)
      .set('Cookie', ctx.alice.cookie)
      .set('Origin', ORIGIN)
      .send({
        content: 'Message sent through HTTP',
      })
      .expect(201);

    await vi.waitFor(() => {
      expect(charlie.events).toContainEqual({
        event: 'dm.message',
        data: expect.objectContaining({
          id: response.body.id,
          conversationId: ctx.conversationId,
          content: 'Message sent through HTTP',
          sender: expect.objectContaining({
            id: ctx.alice.id,
          }),
        }),
      });
    }, {
      timeout: 3000,
    });
  });

  it('broadcasts private messages only to participants', async () => {
    const alice = await connect(ctx.alice.cookie);
    const bob = await connect(ctx.bob.cookie);
    const charlie = await connect(ctx.charlie.cookie);

    const response = await request(ctx.app.getHttpServer())
      .post(`/dm/conversations/${ctx.conversationId}/messages`)
      .set('Cookie', ctx.alice.cookie)
      .set('Origin', ORIGIN)
      .send({
        content: 'Private message for Charlie only',
      })
      .expect(201);

    const messageId = response.body.id as string;

    await vi.waitFor(() => {
      expect(alice.events).toContainEqual({
        event: 'dm.message',
        data: expect.objectContaining({
          id: messageId,
        }),
      });

      expect(charlie.events).toContainEqual({
        event: 'dm.message',
        data: expect.objectContaining({
          id: messageId,
        }),
      });
    }, {
      timeout: 3000,
    });

    // Give unexpected broadcasts time to arrive.
    await new Promise((resolve) => setTimeout(resolve, 300));

    const bobReceivedMessage = bob.events.some(
      (event) => {
        if (event.event !== 'dm.message') {
          return false;
        }

        const message = event.data as {
          id?: string;
        };

        return message?.id === messageId;
      },
    );

    expect(bobReceivedMessage).toBe(false);
  });
});
