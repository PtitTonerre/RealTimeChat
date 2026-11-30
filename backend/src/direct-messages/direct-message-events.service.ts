import {
  HttpException,
  Injectable,
  Logger,
  OnModuleDestroy,
} from '@nestjs/common';

import { Subscription } from 'rxjs';
import { WebSocket } from 'ws';

import { ChatConnectionsService } from '../chat/chat-connections.service.js';
import {
  DirectMessagesService,
  type DirectMessageSavedEvent,
} from './direct-messages.service.js';

@Injectable()
export class DirectMessageEventsService
  implements OnModuleDestroy
{
  private readonly logger = new Logger(
    DirectMessageEventsService.name,
  );

  private readonly subscription: Subscription;

  constructor(
    private readonly messages: DirectMessagesService,
    private readonly connections: ChatConnectionsService,
  ) {
    this.subscription = this.messages.savedMessages$.subscribe(
      (event) => {
        void this.broadcast(event).catch((error: unknown) => {
          this.logger.error(
            'Failed to broadcast private message',
            error,
          );
        });
      },
    );
  }

  onModuleDestroy(): void {
    this.subscription.unsubscribe();
  }

  private send(
    client: WebSocket,
    event: string,
    data: unknown,
  ): void {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify({ event, data }));
    }
  }

  private error(
    client: WebSocket,
    message: string,
    clientMessageId: string | null = null,
  ): void {
    this.send(client, 'dm.error', {
      message,
      clientMessageId,
    });
  }

  private async broadcast(
    event: DirectMessageSavedEvent,
  ): Promise<void> {
    const { participantIds, message } = event;

    for (const connection of this.connections.clientsForUsers(
      participantIds,
    )) {
      try {
        const recipient =
          await this.connections.authorize(connection);

        if (
          recipient?.userId &&
          participantIds.includes(recipient.userId)
        ) {
          this.send(connection, 'dm.message', message);
        }
      } catch (error) {
        this.logger.warn(
          'Failed to notify a private message recipient',
          error,
        );
      }
    }
  }

  async handle(
    client: WebSocket,
    value: unknown,
  ): Promise<void> {
    const session = await this.connections.authorize(client);

    if (!session) return;

    if (!session.userId) {
      this.error(client, 'Login required');
      return;
    }

    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value)
    ) {
      this.error(client, 'Invalid private message');
      return;
    }

    const { conversationId, content, clientMessageId } =
      value as Record<string, unknown>;

    if (
      typeof conversationId !== 'string' ||
      typeof content !== 'string'
    ) {
      this.error(client, 'Invalid private message');
      return;
    }

    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (
      clientMessageId !== undefined &&
      (
        typeof clientMessageId !== 'string' ||
        !uuidPattern.test(clientMessageId)
      )
    ) {
      this.error(client, 'Invalid client message ID');
      return;
    }

    const requestId = clientMessageId as string | undefined;

    try {
      const saved = await this.messages.sendMessage(
        session.userId,
        conversationId,
        content,
        requestId,
      );

      // Confirm successful persistence to the sender.
      // Duplicated requests receive the same message ID.
      this.send(client, 'dm.ack', {
        clientMessageId: requestId ?? null,
        messageId: saved.id,
        conversationId: saved.conversationId,
      });
    } catch (error) {
      let message = 'Could not send private message';

      if (error instanceof HttpException) {
        switch (error.getStatus()) {
          case 404:
            message = 'Conversation not found';
            break;

          case 409:
            message = 'Client message ID already used';
            break;

          default:
            message = 'Invalid private message';
        }
      } else {
        this.logger.error(
          'Failed to send private message',
          error,
        );
      }

      this.error(
        client,
        message,
        requestId ?? null,
      );
    }
  }
}
