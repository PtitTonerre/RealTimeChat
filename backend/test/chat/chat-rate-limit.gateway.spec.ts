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

  it('closes connections exceeding the event limit', async () => {
    const user = await connect(f.gateway);

    user.send.mockClear();

    // The first 20 events are allowed.
    for (let i = 0; i < 20; i++) {
      await f.gateway.handleMessage(
        user.client,
        `Message ${i}`,
      );
    }

    expect(f.db.message.create)
      .toHaveBeenCalledTimes(20);

    expect(user.close).not.toHaveBeenCalled();

    // The 21st event exceeds the limit.
    await f.gateway.handleMessage(
      user.client,
      'Spam message',
    );

    expect(user.close).toHaveBeenCalledWith(
      1008,
      'Rate limit exceeded',
    );

    // No additional message should be persisted.
    expect(f.db.message.create)
      .toHaveBeenCalledTimes(20);

    // The connection must be removed immediately.
    expect(
      f.gateway['handleDisconnect'],
    ).toBeDefined();

    // Further messages from this client are rejected.
    await f.gateway.handleMessage(
      user.client,
      'Another spam message',
    );

    expect(f.db.message.create)
      .toHaveBeenCalledTimes(20);
  });

  it('tracks rate limits separately for each connection', async () => {
    const alice = await connect(f.gateway);
    const bob = await connect(f.gateway);

    alice.send.mockClear();
    bob.send.mockClear();

    // Alice reaches her limit.
    for (let i = 0; i < 20; i++) {
      await f.gateway.handleMessage(
        alice.client,
        `Alice message ${i}`,
      );
    }

    // Bob can still send messages normally.
    await f.gateway.handleMessage(
      bob.client,
      'Hello from Bob',
    );

    expect(alice.close).not.toHaveBeenCalled();
    expect(bob.close).not.toHaveBeenCalled();

    // Alice exceeds her own limit.
    await f.gateway.handleMessage(
      alice.client,
      'Too many messages',
    );

    expect(alice.close).toHaveBeenCalledWith(
      1008,
      'Rate limit exceeded',
    );

    // Bob must remain connected and authorized.
    await f.gateway.handleMessage(
      bob.client,
      'Bob is still connected',
    );

    expect(bob.close).not.toHaveBeenCalled();

    expect(events(bob)).toContainEqual({
      event: 'chat.message',
      data: expect.objectContaining({
        content: 'Bob is still connected',
      }),
    });
  });

  it('allows new events after the rate limit window', async () => {
    const user = await connect(f.gateway);

    user.send.mockClear();

    // Fill the quota.
    for (let i = 0; i < 20; i++) {
      await f.gateway.handleMessage(
        user.client,
        `Message ${i}`,
      );
    }

    expect(f.db.message.create)
      .toHaveBeenCalledTimes(20);

    // Advance the clock beyond the 10-second window.
    currentTime += 10_001;

    // The quota is available again.
    await f.gateway.handleMessage(
      user.client,
      'Message after window',
    );

    expect(user.close).not.toHaveBeenCalled();

    expect(f.db.message.create)
      .toHaveBeenCalledTimes(21);

    expect(events(user)).toContainEqual({
      event: 'chat.message',
      data: expect.objectContaining({
        content: 'Message after window',
      }),
    });
  });
});
