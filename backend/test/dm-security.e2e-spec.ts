import request from 'supertest';
import { createDmTestContext, ORIGIN } from './helpers/dm-test.helpers.js';
import type { DmTestContext } from './helpers/dm-test.helpers.js';

import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
} from 'vitest';

describe('Direct messages - HTTP security (e2e)', () => {
  let ctx: DmTestContext;

  beforeAll(async () => {
    ctx = await createDmTestContext(true);
  });

  afterAll(async () => {
    if (ctx) {
      await ctx.cleanup();
    }
  });

  it('allows participants to read their conversation', async () => {
    const response = await request(ctx.app.getHttpServer())
      .get(`/dm/conversations/${ctx.conversationId}/messages`)
      .set('Cookie', ctx.charlie.cookie)
      .expect(200);

    expect(response.body.messages).toHaveLength(1);

    expect(response.body.messages[0].content)
      .toBe('Private message from Alice');
  });

  it('forbids Bob from reading the conversation', async () => {
    await request(ctx.app.getHttpServer())
      .get(`/dm/conversations/${ctx.conversationId}/messages`)
      .set('Cookie', ctx.bob.cookie)
      .expect(404);
  });

  it('forbids Bob from sending private messages', async () => {
    await request(ctx.app.getHttpServer())
      .post(`/dm/conversations/${ctx.conversationId}/messages`)
      .set('Cookie', ctx.bob.cookie)
      .set('Origin', ORIGIN)
      .send({
        content: 'Unauthorized message',
      })
      .expect(404);

    const response = await request(ctx.app.getHttpServer())
      .get(`/dm/conversations/${ctx.conversationId}/messages`)
      .set('Cookie', ctx.alice.cookie)
      .expect(200);

    expect(response.body.messages).toHaveLength(1);
  });

  it('hides the conversation from Bob', async () => {
    const response = await request(ctx.app.getHttpServer())
      .get('/dm/conversations')
      .set('Cookie', ctx.bob.cookie)
      .expect(200);

    const visible = (
      response.body as Array<{ id: string }>
    ).some(
      (conversation) =>
        conversation.id === ctx.conversationId,
    );

    expect(visible).toBe(false);
  });

  it('rejects unauthenticated access', async () => {
    await request(ctx.app.getHttpServer())
      .get('/dm/conversations')
      .expect(401);

    await request(ctx.app.getHttpServer())
      .get(`/dm/conversations/${ctx.conversationId}/messages`)
      .expect(401);

    await request(ctx.app.getHttpServer())
      .post(`/dm/conversations/${ctx.conversationId}/messages`)
      .set('Origin', ORIGIN)
      .send({
        content: 'Anonymous message',
      })
      .expect(401);
  });
});
