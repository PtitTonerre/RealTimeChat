import { Subject } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service.js';

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

export interface DirectMessageSavedEvent {
  participantIds: string[];
  message: {
    id: string;
    conversationId: string;
    content: string;
    sentAt: Date;
    sender: {
      id: string;
      username: string;
    };
    replyToId: string | null;
    replyTo: {
      id: string;
      content: string;
      sender: {
        id: string;
        username: string;
      };
    } | null;
  };
}

const MESSAGE_SELECT = {
  id: true,
  conversationId: true,
  clientMessageId: true,
  content: true,
  sentAt: true,
  replyToId: true,
  sender: {
    select: {
      id: true,
      username: true,
    },
  },
  replyTo: {
    select: {
      id: true,
      content: true,
      sender: {
        select: {
          id: true,
          username: true,
        },
      },
    },
  },
} as const;

@Injectable()
export class DirectMessagesService {
  private readonly messageSaved =
    new Subject<DirectMessageSavedEvent>();

  readonly savedMessages$ =
    this.messageSaved.asObservable();

  constructor(
    private readonly prisma: PrismaService,
  ) {}

  async createConversation(
    userId: string,
    otherUserId: string,
  ) {
    if (userId === otherUserId) {
      throw new BadRequestException(
        'You cannot message yourself',
      );
    }

    const otherUser =
      await this.prisma.user.findUnique({
        where: { id: otherUserId },
        select: {
          id: true,
          username: true,
        },
      });

    if (!otherUser) {
      throw new NotFoundException('User not found');
    }

    const [userAId, userBId] =
      [userId, otherUserId].sort();

    const conversation =
      await this.prisma.directConversation.upsert({
        where: {
          userAId_userBId: {
            userAId,
            userBId,
          },
        },
        update: {},
        create: {
          userAId,
          userBId,
        },
        select: {
          id: true,
          createdAt: true,
        },
      });

    return {
      ...conversation,
      otherUser,
    };
  }

  async getConversations(userId: string) {
    const conversations =
      await this.prisma.directConversation.findMany({
        where: {
          OR: [
            { userAId: userId },
            { userBId: userId },
          ],
        },
        include: {
          userA: {
            select: {
              id: true,
              username: true,
            },
          },
          userB: {
            select: {
              id: true,
              username: true,
            },
          },
          messages: {
            orderBy: [
              { sentAt: 'desc' },
              { id: 'desc' },
            ],
            take: 1,
            select: {
              id: true,
              content: true,
              senderId: true,
              sentAt: true,
            },
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
        take: 50,
      });

    return conversations.map((conversation) => ({
      id: conversation.id,
      createdAt: conversation.createdAt,
      otherUser:
        conversation.userAId === userId
          ? conversation.userB
          : conversation.userA,
      lastMessage:
        conversation.messages[0] ?? null,
    }));
  }

  private async requireParticipant(
    userId: string,
    conversationId: string,
  ) {
    const conversation =
      await this.prisma.directConversation.findFirst({
        where: {
          id: conversationId,
          OR: [
            { userAId: userId },
            { userBId: userId },
          ],
        },
        select: {
          id: true,
          userAId: true,
          userBId: true,
        },
      });

    if (!conversation) {
      throw new NotFoundException(
        'Conversation not found',
      );
    }

    return conversation;
  }

  async getParticipantIds(
    userId: string,
    conversationId: string,
  ): Promise<string[]> {
    const conversation = await this.requireParticipant(
      userId,
      conversationId,
    );

    return [
      conversation.userAId,
      conversation.userBId,
    ];
  }

  async getMessages(
    userId: string,
    conversationId: string,
    cursor?: string,
  ) {
    await this.requireParticipant(
      userId,
      conversationId,
    );

    if (cursor) {
      const cursorMessage =
        await this.prisma.directMessage.findFirst({
          where: {
            id: cursor,
            conversationId,
          },
          select: {
            id: true,
          },
        });

      if (!cursorMessage) {
        throw new BadRequestException(
          'Invalid cursor',
        );
      }
    }

    const messages =
      await this.prisma.directMessage.findMany({
        where: { conversationId },
        orderBy: [
          { sentAt: 'desc' },
          { id: 'desc' },
        ],
        take: 31,
        ...(cursor
          ? {
              cursor: { id: cursor },
              skip: 1,
            }
          : {}),
        select: MESSAGE_SELECT,
      });

    const hasMore = messages.length > 30;
    const page = messages.slice(0, 30);

    return {
      messages: page.reverse(),
      nextCursor: hasMore
        ? page[0].id
        : null,
    };
  }

  async sendMessage(
    userId: string,
    conversationId: string,
    content: string,
    clientMessageId?: string,
    replyToId?: string,
  ) {
    const conversation =
      await this.requireParticipant(
        userId,
        conversationId,
      );

    const text = content.trim();

    if (!text || text.length > 500) {
      throw new BadRequestException(
        'Invalid message content',
      );
    }

    const normalizedReplyId = replyToId ?? null;

    // Idempotency must be checked before validating
    // the reply target. A retry should still succeed
    // if the original target was deleted afterward.
    async function checkExisting(
      prisma: PrismaService,
    ) {
      if (!clientMessageId) return null;

      const existing =
        await prisma.directMessage.findFirst({
          where: {
            senderId: userId,
            clientMessageId,
          },
          select: MESSAGE_SELECT,
        });

      if (!existing) return null;

      if (
        existing.conversationId !== conversationId ||
        existing.content !== text ||
        (existing.replyToId ?? null) !==
          normalizedReplyId
      ) {
        throw new ConflictException(
          'Client message ID already used for another message',
        );
      }

      return existing;
    }

    const existing = await checkExisting(
      this.prisma,
    );

    if (existing) {
      return existing;
    }

    if (replyToId) {
      const target =
        await this.prisma.directMessage.findFirst({
          where: {
            id: replyToId,
            conversationId,
          },
          select: {
            id: true,
          },
        });

      if (!target) {
        throw new BadRequestException(
          'Reply target not found in this conversation',
        );
      }
    }

    let saved;

    try {
      saved =
        await this.prisma.directMessage.create({
          data: {
            conversationId,
            senderId: userId,
            content: text,
            ...(clientMessageId
              ? { clientMessageId }
              : {}),
            ...(replyToId
              ? { replyToId }
              : {}),
          },
          select: MESSAGE_SELECT,
        });
    } catch (error) {
      // Concurrent duplicate requests are handled
      // by the database's unique constraint.
      const isUniqueConflict =
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'P2002';

      if (
        !isUniqueConflict ||
        !clientMessageId
      ) {
        throw error;
      }

      const existingAfterConflict =
        await checkExisting(this.prisma);

      if (existingAfterConflict) {
        return existingAfterConflict;
      }

      throw error;
    }

    // Only newly created messages are broadcast.
    this.messageSaved.next({
      participantIds: [
        conversation.userAId,
        conversation.userBId,
      ],
      message: saved,
    });

    return saved;
  }
}
