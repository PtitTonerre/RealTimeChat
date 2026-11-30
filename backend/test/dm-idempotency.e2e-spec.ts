import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';

import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from 'vitest';

import {
  createDmTestContext,
  ORIGIN,
  type DmTestContext,
} from './helpers/dm-test.helpers.js';

describe('Direct messages - Idempotency (e2e)', () => {
  let ctx: DmTestContext;
  let prisma: PrismaService;

  beforeAll(async () => {
    ctx = await createDmTestContext();
    prisma = ctx.app.get(PrismaService);
  });

  afterAll(async () => {
    if (ctx) {
      await ctx.cleanup();
    }
  });

  function sendMessage(
    clientMessageId: string,
    content: string,
  ) {
    return request(ctx.app.getHttpServer())
      .post(
        `/dm/conversations/${ctx.conversationId}/messages`,
      )
      .set('Cookie', ctx.alice.cookie)
      .set('Origin', ORIGIN)
      .send({
        content,
        clientMessageId,
      });
  }

  async function countMessages(
    clientMessageId: string,
  ): Promise<number> {
    return prisma.directMessage.count({
      where: {
        senderId: ctx.alice.id,
        clientMessageId,
      },
    });
  }

  it('creates only one message for repeated requests', async () => {
    const clientMessageId = randomUUID();
    const content = 'Idempotent message';

    const first = await sendMessage(
      clientMessageId,
      content,
    ).expect(201);

    const second = await sendMessage(
      clientMessageId,
      content,
    ).expect(201);

    expect(second.body.id).toBe(first.body.id);

    expect(second.body.clientMessageId)
      .toBe(clientMessageId);

    expect(
      await countMessages(clientMessageId),
    ).toBe(1);
  });

  it('handles concurrent requests without duplicates', async () => {
    const clientMessageId = randomUUID();
    const content = 'Concurrent message';

    const [first, second] = await Promise.all([
      sendMessage(clientMessageId, content),
      sendMessage(clientMessageId, content),
    ]);

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);

    expect(first.body.id).toBe(second.body.id);

    expect(
      await countMessages(clientMessageId),
    ).toBe(1);
  });

  it('rejects reusing an ID with different content', async () => {
    const clientMessageId = randomUUID();

    const first = await sendMessage(
      clientMessageId,
      'Original message',
    ).expect(201);

    const second = await sendMessage(
      clientMessageId,
      'Modified message',
    ).expect(409);

    expect(second.body.statusCode).toBe(409);

    expect(
      await countMessages(clientMessageId),
    ).toBe(1);

    const savedMessage =
      await prisma.directMessage.findFirst({
        where: {
          senderId: ctx.alice.id,
          clientMessageId,
        },
      });

    expect(savedMessage?.id).toBe(first.body.id);

    expect(savedMessage?.content)
      .toBe('Original message');
  });
});
