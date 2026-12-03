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

const MALICIOUS_ORIGIN = 'https://malicious.example';

describe('CSRF protection (e2e)', () => {
  let ctx: DmTestContext;

  beforeAll(async () => {
    ctx = await createDmTestContext();
  });

  afterAll(async () => {
    if (ctx) {
      await ctx.cleanup();
    }
  });

  it('rejects logout requests from untrusted origins', async () => {
    const server = ctx.app.getHttpServer();

    await request(server)
      .post('/auth/logout')
      .set('Cookie', ctx.bob.cookie)
      .set('Origin', MALICIOUS_ORIGIN)
      .expect(403);

    await request(server)
      .post('/auth/logout')
      .set('Cookie', ctx.bob.cookie)
      .expect(403);

    // Rejected requests must not revoke the session.
    const response = await request(server)
      .get('/auth/me')
      .set('Cookie', ctx.bob.cookie)
      .expect(200);

    expect(response.body.id).toBe(ctx.bob.id);
  });

  it('allows logout from the trusted origin', async () => {
    const server = ctx.app.getHttpServer();

    await request(server)
      .post('/auth/logout')
      .set('Cookie', ctx.bob.cookie)
      .set('Origin', ORIGIN)
      .expect(200);

    // The previous session token must no longer work.
    await request(server)
      .get('/auth/me')
      .set('Cookie', ctx.bob.cookie)
      .expect(401);
  });

  it('rejects private messages from untrusted origins', async () => {
    const server = ctx.app.getHttpServer();

    await request(server)
      .post(
        `/dm/conversations/${ctx.conversationId}/messages`,
      )
      .set('Cookie', ctx.alice.cookie)
      .set('Origin', MALICIOUS_ORIGIN)
      .send({
        content: 'Unauthorized cross-origin message',
      })
      .expect(403);

    await request(server)
      .post(
        `/dm/conversations/${ctx.conversationId}/messages`,
      )
      .set('Cookie', ctx.alice.cookie)
      .send({
        content: 'Message without Origin',
      })
      .expect(403);

    // Neither rejected request should persist a message.
    const response = await request(server)
      .get(
        `/dm/conversations/${ctx.conversationId}/messages`,
      )
      .set('Cookie', ctx.alice.cookie)
      .expect(200);

    expect(response.body.messages).toHaveLength(0);
  });
});
