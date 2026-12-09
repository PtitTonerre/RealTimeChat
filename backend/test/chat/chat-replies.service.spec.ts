import { BadRequestException,} from '@nestjs/common';
import { ChatService } from '../../src/chat/chat.service.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import {
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

const REPLY_ID = '123e4567-e89b-42d3-a456-426614174000';

const sender = {
  id: 'alice-id',
  username: 'Alice',
};

const originalMessage = {
  id: REPLY_ID,
  content: 'Original message',
  senderId: 'bob-id',
  senderUsername: 'Bob',
};

function createMockDatabase() {
  return {
    room: {
      upsert: vi.fn().mockResolvedValue({
        id: 'general-room-id',
        name: 'general',
      }),
    },
    message: {
      findFirst: vi.fn().mockResolvedValue({
        id: REPLY_ID,
      }),
      create: vi.fn().mockResolvedValue({
        id: 'new-message-id',
        content: 'My reply',
        senderId: sender.id,
        senderUsername: sender.username,
        sentAt: new Date('2026-12-08T12:00:00.000Z'),
        replyTo: originalMessage,
      }),
      findMany: vi.fn().mockResolvedValue([]),
    },
  };
}

describe('ChatService - Replies', () => {
  let service: ChatService;
  let db: ReturnType<typeof createMockDatabase>;

  beforeEach(() => {
    db = createMockDatabase();

    service = new ChatService(
      db as unknown as PrismaService,
    );
  });

  it('accepts a message with a valid reply ID', () => {
    expect(
      service.createMessage({
        content: '  My reply  ',
        replyToId: REPLY_ID,
      }),
    ).toEqual({
      content: 'My reply',
      replyToId: REPLY_ID,
    });
  });

  it('rejects an invalid reply ID', () => {
    expect(
      service.createMessage({
        content: 'My reply',
        replyToId: 'invalid-id',
      }),
    ).toBeNull();
  });

  it('saves a reply to a message in the same room', async () => {
    const result = await service.saveMessage(
      'general',
      {
        content: 'My reply',
        replyToId: REPLY_ID,
      },
      sender,
    );

    expect(db.message.findFirst).toHaveBeenCalledWith({
      where: {
        id: REPLY_ID,
        roomId: 'general-room-id',
      },
      select: {
        id: true,
      },
    });

    expect(db.message.create).toHaveBeenCalledWith({
      data: {
        content: 'My reply',
        senderId: sender.id,
        senderUsername: sender.username,
        room: {
          connect: {
            id: 'general-room-id',
          },
        },
        replyTo: {
          connect: {
            id: REPLY_ID,
          },
        },
      },
      include: {
        replyTo: true,
      },
    });

    expect(result.replyTo).toEqual({
      id: REPLY_ID,
      content: 'Original message',
      sender: {
        id: 'bob-id',
        username: 'Bob',
      },
    });
  });

  it('rejects replies to messages outside the room', async () => {
    db.message.findFirst.mockResolvedValue(null);

    await expect(
      service.saveMessage(
        'general',
        {
          content: 'My reply',
          replyToId: REPLY_ID,
        },
        sender,
      ),
    ).rejects.toThrow(BadRequestException);

    expect(db.message.create).not.toHaveBeenCalled();
  });

  it('rejects replies to deleted or unknown messages', async () => {
    db.message.findFirst.mockResolvedValue(null);

    await expect(
      service.saveMessage(
        'general',
        {
          content: 'Reply to missing message',
          replyToId: REPLY_ID,
        },
        sender,
      ),
    ).rejects.toThrow(
      'Reply target not found in this room',
    );

    expect(db.message.create).not.toHaveBeenCalled();
  });

  it('includes the original message in chat history', async () => {
    db.message.findMany.mockResolvedValue([
      {
        id: 'new-message-id',
        content: 'My reply',
        senderId: sender.id,
        senderUsername: sender.username,
        sentAt: new Date('2026-12-08T12:00:00.000Z'),
        replyTo: originalMessage,
      },
    ]);

    const history = await service.getHistory('general');

    expect(db.message.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: {
          replyTo: true,
        },
      }),
    );

    expect(history[0]).toMatchObject({
      content: 'My reply',
      replyTo: {
        id: REPLY_ID,
        content: 'Original message',
        sender: {
          id: 'bob-id',
          username: 'Bob',
        },
      },
    });
  });
});
