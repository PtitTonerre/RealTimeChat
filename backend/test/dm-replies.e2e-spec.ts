import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createDmTestContext, ORIGIN } from './helpers/dm-test.helpers.js';
import type { DmTestContext, TestAccount } from './helpers/dm-test.helpers.js';

import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from 'vitest';

describe('Direct messages - Replies (e2e)', () => {
  let ctx: DmTestContext;
  let prisma: PrismaService;

  let originalId: string;
  let secondMessageId: string;
  let otherConversationId: string;
  let otherConversationMessageId: string;

  beforeAll(async () => {
    ctx = await createDmTestContext();
    prisma = ctx.app.get(PrismaService);

    const original = await sendMessage(
      ctx.alice,
      ctx.conversationId,
      'Original message from Alice',
    ).expect(201);

    originalId = original.body.id as string;

    const second = await sendMessage(
      ctx.charlie,
      ctx.conversationId,
      'Another message from Charlie',
    ).expect(201);

    secondMessageId = second.body.id as string;

    const otherConversation = await request(
      ctx.app.getHttpServer(),
    )
      .post('/dm/conversations')
      .set('Cookie', ctx.alice.cookie)
      .set('Origin', ORIGIN)
      .send({
        otherUserId: ctx.bob.id,
      })
      .expect(201);

    otherConversationId =
      otherConversation.body.id as string;

    const otherMessage = await sendMessage(
      ctx.alice,
      otherConversationId,
      'A message in another conversation',
    ).expect(201);

    otherConversationMessageId =
      otherMessage.body.id as string;
  });

  afterAll(async () => {
    if (ctx) {
      await ctx.cleanup();
    }
  });

  function sendMessage(
    account: TestAccount,
    conversationId: string,
    content: string,
    replyToId?: string,
    clientMessageId?: string,
  ) {
    return request(ctx.app.getHttpServer())
      .post(
        `/dm/conversations/${conversationId}/messages`,
      )
      .set('Cookie', account.cookie)
      .set('Origin', ORIGIN)
      .send({
        content,
        ...(replyToId ? { replyToId } : {}),
        ...(clientMessageId
          ? { clientMessageId }
          : {}),
      });
  }

  it('creates a reply in the same conversation', async () => {
    const response = await sendMessage(
      ctx.charlie,
      ctx.conversationId,
      'This is my reply',
      originalId,
    ).expect(201);

    expect(response.body).toMatchObject({
      conversationId: ctx.conversationId,
      content: 'This is my reply',
      replyToId: originalId,
      replyTo: {
        id: originalId,
        content: 'Original message from Alice',
        sender: {
          id: ctx.alice.id,
        },
      },
    });

    const saved = await prisma.directMessage.findUnique({
      where: {
        id: response.body.id as string,
      },
    });

    expect(saved?.replyToId).toBe(originalId);
  });

  it('includes the quoted message in history', async () => {
    const content = `History reply ${randomUUID()}`;

    const reply = await sendMessage(
      ctx.charlie,
      ctx.conversationId,
      content,
      originalId,
    ).expect(201);

    const response = await request(
      ctx.app.getHttpServer(),
    )
      .get(
        `/dm/conversations/${ctx.conversationId}/messages`,
      )
      .set('Cookie', ctx.alice.cookie)
      .expect(200);

    const messages = response.body.messages as Array<{
      id: string;
      replyToId: string | null;
      replyTo: {
        id: string;
        content: string;
        sender: {
          id: string;
          username: string;
        };
      } | null;
    }>;

    const savedReply = messages.find(
      (message) => message.id === reply.body.id,
    );

    expect(savedReply).toBeDefined();

    expect(savedReply?.replyToId).toBe(originalId);

    expect(savedReply?.replyTo).toMatchObject({
      id: originalId,
      content: 'Original message from Alice',
      sender: {
        id: ctx.alice.id,
      },
    });
  });

  it('rejects a reply to another conversation', async () => {
    await sendMessage(
      ctx.charlie,
      ctx.conversationId,
      'Cross-conversation reply',
      otherConversationMessageId,
    ).expect(400);

    const invalidReply = await prisma.directMessage.findFirst({
      where: {
        conversationId: ctx.conversationId,
        content: 'Cross-conversation reply',
      },
    });

    expect(invalidReply).toBeNull();
  });

  it('rejects a reply from a non-participant', async () => {
    await sendMessage(
      ctx.bob,
      ctx.conversationId,
      'Unauthorized reply',
      originalId,
    ).expect(404);

    const invalidReply = await prisma.directMessage.findFirst({
      where: {
        conversationId: ctx.conversationId,
        content: 'Unauthorized reply',
      },
    });

    expect(invalidReply).toBeNull();
  });

  it('reuses an existing reply without creating duplicates', async () => {
    const clientMessageId = randomUUID();
    const content = 'Idempotent reply';

    const first = await sendMessage(
      ctx.charlie,
      ctx.conversationId,
      content,
      originalId,
      clientMessageId,
    ).expect(201);

    const second = await sendMessage(
      ctx.charlie,
      ctx.conversationId,
      content,
      originalId,
      clientMessageId,
    ).expect(201);

    expect(second.body.id).toBe(first.body.id);
    expect(second.body.replyToId).toBe(originalId);

    const count = await prisma.directMessage.count({
      where: {
        senderId: ctx.charlie.id,
        clientMessageId,
      },
    });

    expect(count).toBe(1);
  });

  it('rejects changing the reply target for the same client ID', async () => {
    const clientMessageId = randomUUID();
    const content = 'Reply target must remain unchanged';

    const first = await sendMessage(
      ctx.charlie,
      ctx.conversationId,
      content,
      originalId,
      clientMessageId,
    ).expect(201);

    const conflict = await sendMessage(
      ctx.charlie,
      ctx.conversationId,
      content,
      secondMessageId,
      clientMessageId,
    ).expect(409);

    expect(conflict.body.statusCode).toBe(409);

    const saved = await prisma.directMessage.findFirst({
      where: {
        senderId: ctx.charlie.id,
        clientMessageId,
      },
    });

    expect(saved?.id).toBe(first.body.id);
    expect(saved?.replyToId).toBe(originalId);

    const count = await prisma.directMessage.count({
      where: {
        senderId: ctx.charlie.id,
        clientMessageId,
      },
    });

    expect(count).toBe(1);
  });
});
