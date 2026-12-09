import { BadRequestException, ConflictException } from '@nestjs/common';
import { DirectMessagesService } from '../../src/direct-messages/direct-messages.service.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

const CONVERSATION_ID = 'conversation-1';
const REPLY_ID =
  '123e4567-e89b-42d3-a456-426614174000';
const OTHER_REPLY_ID =
  '123e4567-e89b-42d3-a456-426614174001';
const CLIENT_ID =
  '9f2adbd6-56ce-41f8-a66b-40892f90b21c';

const conversation = {
  id: CONVERSATION_ID,
  userAId: 'alice',
  userBId: 'bob',
};

const quotedMessage = {
  id: REPLY_ID,
  content: 'Original message',
  sender: {
    id: 'bob',
    username: 'Bob',
  },
};

function createSavedMessage(
  replyToId: string | null = REPLY_ID,
) {
  return {
    id: 'saved-message',
    conversationId: CONVERSATION_ID,
    clientMessageId: CLIENT_ID,
    content: 'My reply',
    sentAt: new Date('2026-12-08T12:00:00Z'),
    sender: {
      id: 'alice',
      username: 'Alice',
    },
    replyToId,
    replyTo: replyToId
      ? quotedMessage
      : null,
  };
}

describe('DirectMessagesService - Replies', () => {
  const db = {
    directConversation: {
      findFirst: vi.fn(),
    },
    directMessage: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
    },
  };

  let service: DirectMessagesService;

  beforeEach(() => {
    vi.resetAllMocks();

    db.directConversation.findFirst.mockResolvedValue(
      conversation,
    );

    db.directMessage.findFirst.mockResolvedValue({
      id: REPLY_ID,
    });

    db.directMessage.create.mockResolvedValue(
      createSavedMessage(),
    );

    service = new DirectMessagesService(
      db as unknown as PrismaService,
    );
  });

  it('saves a reply in the same conversation', async () => {
    const result = await service.sendMessage(
      'alice',
      CONVERSATION_ID,
      'My reply',
      undefined,
      REPLY_ID,
    );

    expect(db.directMessage.findFirst)
      .toHaveBeenCalledWith({
        where: {
          id: REPLY_ID,
          conversationId: CONVERSATION_ID,
        },
        select: { id: true },
      });

    expect(db.directMessage.create)
      .toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            conversationId: CONVERSATION_ID,
            senderId: 'alice',
            content: 'My reply',
            replyToId: REPLY_ID,
          },
        }),
      );

    expect(result.replyTo).toEqual(quotedMessage);
  });

  it('rejects a reply outside the conversation', async () => {
    db.directMessage.findFirst.mockResolvedValue(null);

    await expect(
      service.sendMessage(
        'alice',
        CONVERSATION_ID,
        'My reply',
        undefined,
        OTHER_REPLY_ID,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(db.directMessage.create)
      .not.toHaveBeenCalled();
  });

  it('broadcasts only the newly created reply', async () => {
    const events: unknown[] = [];

    const subscription =
      service.savedMessages$.subscribe(
        (event) => events.push(event),
      );

    try {
      await service.sendMessage(
        'alice',
        CONVERSATION_ID,
        'My reply',
        undefined,
        REPLY_ID,
      );

      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        participantIds: ['alice', 'bob'],
        message: {
          replyToId: REPLY_ID,
          replyTo: quotedMessage,
        },
      });
    } finally {
      subscription.unsubscribe();
    }
  });

  it('returns an existing identical reply without broadcasting', async () => {
    const saved = createSavedMessage();

    db.directMessage.findFirst.mockResolvedValue(
      saved,
    );

    const events: unknown[] = [];

    const subscription =
      service.savedMessages$.subscribe(
        (event) => events.push(event),
      );

    try {
      const result = await service.sendMessage(
        'alice',
        CONVERSATION_ID,
        'My reply',
        CLIENT_ID,
        REPLY_ID,
      );

      expect(result).toEqual(saved);
      expect(db.directMessage.create)
        .not.toHaveBeenCalled();
      expect(events).toHaveLength(0);
    } finally {
      subscription.unsubscribe();
    }
  });

  it('rejects changing the reply target for the same client ID', async () => {
    db.directMessage.findFirst.mockResolvedValue(
      createSavedMessage(),
    );

    await expect(
      service.sendMessage(
        'alice',
        CONVERSATION_ID,
        'My reply',
        CLIENT_ID,
        OTHER_REPLY_ID,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(db.directMessage.create)
      .not.toHaveBeenCalled();
  });

  it('preserves the reply target during concurrent retry', async () => {
    const saved = createSavedMessage();

    db.directMessage.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: REPLY_ID })
      .mockResolvedValueOnce(saved);

    db.directMessage.create.mockRejectedValue({
      code: 'P2002',
    });

    const result = await service.sendMessage(
      'alice',
      CONVERSATION_ID,
      'My reply',
      CLIENT_ID,
      REPLY_ID,
    );

    expect(result).toEqual(saved);
    expect(db.directMessage.create)
      .toHaveBeenCalledTimes(1);
  });

  it('includes the quoted message in history', async () => {
    db.directMessage.findMany.mockResolvedValue([
      createSavedMessage(),
    ]);

    const result = await service.getMessages(
      'alice',
      CONVERSATION_ID,
    );

    expect(result.messages[0].replyTo)
      .toEqual(quotedMessage);

    expect(db.directMessage.findMany)
      .toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({
            replyToId: true,
            replyTo: expect.any(Object),
          }),
        }),
      );
  });
});
