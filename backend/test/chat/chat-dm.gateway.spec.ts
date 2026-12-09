import { NotFoundException } from '@nestjs/common';

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import {
  alice,
  bob,
  charlie,
  connect,
  createGatewayFixture,
  events,
} from './chat-gateway.fixture.js';

describe('ChatGateway - direct messages', () => {
  let f: Awaited<
    ReturnType<typeof createGatewayFixture>
  >;

  beforeEach(async () => {
    f = await createGatewayFixture();
  });

  afterEach(async () => {
    await f.close();
  });

  it('rejects private messages after session revocation', async () => {
    f.auth.getAuthenticatedUser
      .mockResolvedValueOnce(alice)
      .mockResolvedValueOnce(null);

    const user = await connect(
      f.gateway,
      'alice-token',
    );

    user.send.mockClear();

    await f.gateway.sendDirectMessage(user.client, {
      conversationId: 'conversation-1',
      content: 'This message must not be sent',
    });

    expect(user.close).toHaveBeenCalledWith(
      1008,
      'Session expired',
    );

    expect(
      f.directMessages.getParticipantIds,
    ).not.toHaveBeenCalled();

    expect(
      f.directMessages.sendMessage,
    ).not.toHaveBeenCalled();
  });

  it('rejects messages from guests', async () => {
    const guest = await connect(f.gateway);

    guest.send.mockClear();

    await f.gateway.sendDirectMessage(guest.client, {
      conversationId: 'conversation-1',
      content: 'Hello!',
    });

    expect(events(guest)).toContainEqual({
      event: 'dm.error',
      data: {
        message: 'Login required',
        clientMessageId: null,
      },
    });

    expect(
      f.directMessages.sendMessage,
    ).not.toHaveBeenCalled();
  });

  it('sends messages only to the two participants', async () => {
    const accounts = new Map([
      ['alice-token', alice],
      ['bob-token', bob],
      ['charlie-token', charlie],
    ]);

    f.auth.getAuthenticatedUser.mockImplementation(
      async (token?: string) =>
        accounts.get(token ?? '') ?? null,
    );

    const a = await connect(
      f.gateway,
      'alice-token',
    );

    const b = await connect(
      f.gateway,
      'bob-token',
    );

    const c = await connect(
      f.gateway,
      'charlie-token',
    );

    a.send.mockClear();
    b.send.mockClear();
    c.send.mockClear();

    const savedMessage = {
      id: 'dm-1',
      conversationId: 'conversation-1',
      content: 'Hello Bob!',
      sentAt: new Date(
        '2026-11-24T12:00:00.000Z',
      ),
      sender: {
        id: alice.id,
        username: alice.username,
      },
      replyToId: null,
      replyTo: null,
    };

    f.directMessages.sendMessage.mockImplementation(
      async () => {
        f.savedMessages.next({
          participantIds: [
            alice.id,
            bob.id,
          ],
          message: savedMessage,
        });

        return savedMessage;
      },
    );

    await f.gateway.sendDirectMessage(a.client, {
      conversationId: 'conversation-1',
      content: 'Hello Bob!',
    });

    await vi.waitFor(() => {
      expect(events(a)).toContainEqual({
        event: 'dm.message',
        data: expect.objectContaining({
          id: 'dm-1',
          content: 'Hello Bob!',
        }),
      });

      expect(events(b)).toContainEqual({
        event: 'dm.message',
        data: expect.objectContaining({
          id: 'dm-1',
          content: 'Hello Bob!',
        }),
      });
    });

    expect(events(a)).toContainEqual({
      event: 'dm.ack',
      data: {
        clientMessageId: null,
        messageId: 'dm-1',
        conversationId: 'conversation-1',
      },
    });

    expect(
      events(b).some(
        (event) => event.event === 'dm.ack',
      ),
    ).toBe(false);

    expect(events(c)).toHaveLength(0);

    expect(
      f.directMessages.sendMessage,
    ).toHaveBeenCalledWith(
      alice.id,
      'conversation-1',
      'Hello Bob!',
      undefined,
      undefined,
    );
  });

  it('rejects access to another conversation', async () => {
    f.auth.getAuthenticatedUser.mockResolvedValue(
      alice,
    );

    const user = await connect(
      f.gateway,
      'alice-token',
    );

    user.send.mockClear();

    f.directMessages.sendMessage.mockRejectedValue(
      new NotFoundException(
        'Conversation not found',
      ),
    );

    await f.gateway.sendDirectMessage(user.client, {
      conversationId: 'private-conversation',
      content: 'Unauthorized message',
    });

    expect(events(user)).toContainEqual({
      event: 'dm.error',
      data: {
        message: 'Conversation not found',
        clientMessageId: null,
      },
    });

    expect(
      f.directMessages.sendMessage,
    ).toHaveBeenCalledWith(
      alice.id,
      'private-conversation',
      'Unauthorized message',
      undefined,
      undefined,
    );

    expect(
      f.directMessages.sendMessage,
    ).toHaveBeenCalledTimes(1);
  });

  it('acknowledges a successfully saved private message', async () => {
    const clientMessageId =
      '8c5a9510-5ef9-47fd-95c3-f165ead5e405';

    f.auth.getAuthenticatedUser.mockResolvedValue(alice);

    const user = await connect(
      f.gateway,
      'alice-token',
    );

    user.send.mockClear();

    f.directMessages.sendMessage.mockResolvedValue({
      id: 'dm-1',
      conversationId: 'conversation-1',
      clientMessageId,
      content: 'Hello Bob!',
      sentAt: new Date(),
      sender: {
        id: alice.id,
        username: alice.username,
      },
      replyToId: null,
      replyTo: null,
    });

    await f.gateway.sendDirectMessage(user.client, {
      conversationId: 'conversation-1',
      content: 'Hello Bob!',
      clientMessageId,
    });

    expect(
      f.directMessages.sendMessage,
    ).toHaveBeenCalledWith(
      alice.id,
      'conversation-1',
      'Hello Bob!',
      clientMessageId,
      undefined,
    );

    expect(events(user)).toContainEqual({
      event: 'dm.ack',
      data: {
        clientMessageId,
        messageId: 'dm-1',
        conversationId: 'conversation-1',
      },
    });

    expect(
      events(user).some(
        (event) => event.event === 'dm.error',
      ),
    ).toBe(false);
  });
});
