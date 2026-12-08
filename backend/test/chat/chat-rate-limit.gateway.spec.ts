import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import {
  connect,
  createGatewayFixture,
  events,
} from './chat-gateway.fixture.js';

describe('ChatGateway - rate limiting', () => {
  let f: Awaited<
    ReturnType<typeof createGatewayFixture>
  >;

  let currentTime: number;

  beforeEach(async () => {
    currentTime = 1_000_000;

    vi.spyOn(Date, 'now').mockImplementation(
      () => currentTime,
    );

    f = await createGatewayFixture();
  });

  afterEach(async () => {
    await f.close();
    vi.restoreAllMocks();
  });

  async function sendMessages(
    client: Parameters<typeof f.gateway.handleMessage>[0],
    count: number,
  ): Promise<void> {
    for (let i = 0; i < count; i++) {
      await f.gateway.handleMessage(
        client,
        `Message ${i}`,
      );
    }
  }

  it('rejects excessive messages without closing the socket', async () => {
    const user = await connect(f.gateway);
    user.send.mockClear();

    await sendMessages(user.client, 20);

    expect(f.db.message.create).toHaveBeenCalledTimes(20);

    await f.gateway.handleMessage(
      user.client,
      'Spam message',
    );

    expect(f.db.message.create).toHaveBeenCalledTimes(20);
    expect(user.close).not.toHaveBeenCalled();

    expect(events(user)).toContainEqual({
      event: 'chat.error',
      data: {
        message:
          'Too many messages. Please slow down and try again.',
      },
    });

    await f.gateway.handleMessage(
      user.client,
      'Another spam message',
    );

    expect(f.db.message.create).toHaveBeenCalledTimes(20);

    const warnings = events(user).filter(
      (event) => event.event === 'chat.error',
    );

    expect(warnings).toHaveLength(1);
  });

  it('tracks limits separately for each connection', async () => {
    const alice = await connect(f.gateway);
    const bob = await connect(f.gateway);

    alice.send.mockClear();
    bob.send.mockClear();

    await sendMessages(alice.client, 20);

    await f.gateway.handleMessage(
      alice.client,
      'Too many messages',
    );

    expect(f.db.message.create).toHaveBeenCalledTimes(20);

    await f.gateway.handleMessage(
      bob.client,
      'Hello from Bob',
    );

    expect(f.db.message.create).toHaveBeenCalledTimes(21);

    expect(alice.close).not.toHaveBeenCalled();
    expect(bob.close).not.toHaveBeenCalled();

    expect(events(bob)).toContainEqual({
      event: 'chat.message',
      data: expect.objectContaining({
        content: 'Hello from Bob',
      }),
    });
  });

  it('accepts new messages after the window expires', async () => {
    const user = await connect(f.gateway);
    user.send.mockClear();

    await sendMessages(user.client, 20);

    await f.gateway.handleMessage(
      user.client,
      'Rejected message',
    );

    expect(f.db.message.create).toHaveBeenCalledTimes(20);

    currentTime += 10_001;

    await f.gateway.handleMessage(
      user.client,
      'Message after window',
    );

    expect(f.db.message.create).toHaveBeenCalledTimes(21);
    expect(user.close).not.toHaveBeenCalled();

    expect(events(user)).toContainEqual({
      event: 'chat.message',
      data: expect.objectContaining({
        content: 'Message after window',
      }),
    });
  });

  it('returns the client message ID when a private message is limited', async () => {
    const user = await connect(f.gateway);
    user.send.mockClear();

    await sendMessages(user.client, 20);

    const clientMessageId =
      'e761b2a1-9cb4-4dcf-8db9-14fd69f2cbd8';

    await f.gateway.sendDirectMessage(
      user.client,
      {
        conversationId: 'conversation-1',
        content: 'Private message',
        clientMessageId,
      },
    );

    expect(
      f.directMessages.sendMessage,
    ).not.toHaveBeenCalled();

    expect(events(user)).toContainEqual({
      event: 'dm.error',
      data: {
        message:
          'Too many messages. Please slow down and try again.',
        clientMessageId,
      },
    });

    expect(user.close).not.toHaveBeenCalled();
  });

  it('shares the limit between rooms and messages', async () => {
    const user = await connect(f.gateway);
    user.send.mockClear();

    await sendMessages(user.client, 19);

    await f.gateway.joinRoom(
      user.client,
      'gaming',
    );

    await f.gateway.handleMessage(
      user.client,
      'Rejected in gaming',
    );

    expect(f.db.message.create).toHaveBeenCalledTimes(19);

    expect(events(user)).toContainEqual({
      event: 'chat.error',
      data: {
        message:
          'Too many messages. Please slow down and try again.',
      },
    });
  });
});
