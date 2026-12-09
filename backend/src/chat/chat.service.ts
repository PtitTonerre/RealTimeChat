import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

export const CHAT_ROOMS = [
  'general',
  'gaming',
  'development',
] as const;

export type ChatRoom = (typeof CHAT_ROOMS)[number];

export interface ChatSender {
  id: string;
  username: string;
}

export interface ReplyPreview {
  id: string;
  content: string;
  sender: ChatSender;
}

export interface ChatMessage {
  content: string;
  replyToId?: string;
}

export interface RoomMessage extends ChatMessage {
  id: string;
  room: ChatRoom;
  sender: ChatSender;
  sentAt: string;
  replyTo: ReplyPreview | null;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class ChatService {
  constructor(private readonly prisma: PrismaService) {}

  createMessage(value: unknown): ChatMessage | null {
    const data =
      typeof value === 'string'
        ? { content: value }
        : value;

    if (
      !data ||
      typeof data !== 'object' ||
      Array.isArray(data) ||
      !('content' in data) ||
      typeof data.content !== 'string'
    ) {
      return null;
    }

    const content = data.content.trim();

    if (!content || content.length > 500) {
      return null;
    }

    const replyToId =
      'replyToId' in data ? data.replyToId : undefined;

    if (
      replyToId !== undefined &&
      (typeof replyToId !== 'string' ||
        !UUID_PATTERN.test(replyToId))
    ) {
      return null;
    }

    return {
      content,
      ...(replyToId ? { replyToId } : {}),
    };
  }

  parseRoom(value: unknown): ChatRoom | null {
    if (typeof value !== 'string') {
      return null;
    }

    const room = value.trim();

    return CHAT_ROOMS.find((name) => name === room) ?? null;
  }

  parseUsername(value: unknown): string | null {
    if (typeof value !== 'string') {
      return null;
    }

    const username = value.trim();

    if (!/^[\p{L}\p{N}_-]{2,20}$/u.test(username)) {
      return null;
    }

    return username;
  }

  async usernameExists(username: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: {
        usernameKey: username.toLowerCase(),
      },
      select: { id: true },
    });

    return user !== null;
  }

  async saveMessage(
    room: ChatRoom,
    message: ChatMessage,
    sender: ChatSender,
    userId: string | null = null,
  ): Promise<RoomMessage> {
    const databaseRoom = await this.prisma.room.upsert({
      where: { name: room },
      update: {},
      create: { name: room },
    });

    if (message.replyToId) {
      const target = await this.prisma.message.findFirst({
        where: {
          id: message.replyToId,
          roomId: databaseRoom.id,
        },
        select: { id: true },
      });

      if (!target) {
        throw new BadRequestException(
          'Reply target not found in this room',
        );
      }
    }

    const saved = await this.prisma.message.create({
      data: {
        content: message.content,
        senderId: sender.id,
        senderUsername: sender.username,

        room: {
          connect: { id: databaseRoom.id },
        },

        ...(userId
          ? {
              user: {
                connect: { id: userId },
              },
            }
          : {}),

        ...(message.replyToId
          ? {
              replyTo: {
                connect: { id: message.replyToId },
              },
            }
          : {}),
      },
      include: {
        replyTo: true,
      },
    });

    return {
      id: saved.id,
      room,
      content: saved.content,
      sender: {
        id: saved.senderId,
        username: saved.senderUsername,
      },
      sentAt: saved.sentAt.toISOString(),
      replyTo: saved.replyTo
        ? {
            id: saved.replyTo.id,
            content: saved.replyTo.content,
            sender: {
              id: saved.replyTo.senderId,
              username: saved.replyTo.senderUsername,
            },
          }
        : null,
    };
  }

  async getHistory(room: ChatRoom): Promise<RoomMessage[]> {
    const messages = await this.prisma.message.findMany({
      where: {
        room: {
          is: { name: room },
        },
      },
      orderBy: [
        { sentAt: 'desc' },
        { id: 'desc' },
      ],
      take: 50,
      include: {
        replyTo: true,
      },
    });

    return messages.reverse().map((message) => ({
      id: message.id,
      room,
      content: message.content,
      sender: {
        id: message.senderId,
        username: message.senderUsername,
      },
      sentAt: message.sentAt.toISOString(),
      replyTo: message.replyTo
        ? {
            id: message.replyTo.id,
            content: message.replyTo.content,
            sender: {
              id: message.replyTo.senderId,
              username: message.replyTo.senderUsername,
            },
          }
        : null,
    }));
  }
}
