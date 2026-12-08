import type { Dispatch, SetStateAction } from 'react';
import { appendChatMessage, mergeChatHistory } from './chat-message-state';
import { messagesForUser } from './direct-message-state';
import type { ScopedDirectMessages } from './direct-message-state';
import type { usePendingDirectMessages } from '../hooks/usePendingDirectMessages';

import type {
  ChatMessage,
  ChatSender,
  Room,
  ServerEvent,
} from '../types/chat';

type PendingManager = ReturnType<typeof usePendingDirectMessages>;

export interface IdentityState {
  scope: string;
  sender: ChatSender | null;
}

export interface ChatEventContext {
  userId: string | null;
  scope: string;
  desiredRoom: { current: Room };
  pending: { current: PendingManager };

  setConnected: Dispatch<SetStateAction<boolean>>;
  setIdentity: Dispatch<SetStateAction<IdentityState>>;
  setRoom: Dispatch<SetStateAction<Room>>;
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  setDmState: Dispatch<SetStateAction<ScopedDirectMessages>>;
  setError: Dispatch<SetStateAction<string>>;
  setDirectError: Dispatch<SetStateAction<string>>;

  send: (event: string, data: unknown) => boolean;
  stop: () => void;
  onSessionInvalid: () => void;
}

export function handleChatServerEvent(
  raw: string,
  context: ChatEventContext,
): void {
  const {
    userId,
    scope,
    desiredRoom,
    pending,
    setConnected,
    setIdentity,
    setRoom,
    setMessages,
    setDmState,
    setError,
    setDirectError,
    send,
    stop,
    onSessionInvalid,
  } = context;

  try {
    const message = JSON.parse(raw) as ServerEvent;

    switch (message.event) {
      case 'chat.identity':
        if (userId && message.data.id !== userId) {
          stop();
          setConnected(false);
          setIdentity({ scope, sender: null });
          onSessionInvalid();
          return;
        }

        setIdentity({ scope, sender: message.data });
        setError('');

        if (desiredRoom.current !== 'general') {
          send('chat.join', desiredRoom.current);
        }
        break;

      case 'chat.joined':
        if (message.data.room === desiredRoom.current) {
          setRoom(message.data.room);
        }
        break;

      case 'chat.message':
        setMessages((previous) =>
          appendChatMessage(previous, message.data),
        );
        break;

      case 'chat.history':
        setMessages((previous) =>
          mergeChatHistory(
            previous,
            message.data.room,
            message.data.messages,
          ),
        );
        break;

      case 'chat.error':
        setError(message.data.message);
        break;

      case 'dm.message':
        if (!userId) return;

        pending.current.confirm(message.data);

        setDmState((previous) => {
          const current = messagesForUser(previous, userId);

          if (
            current.some(
              (item) => item.id === message.data.id,
            )
          ) {
            return previous;
          }

          return {
            userId,
            messages: [
              ...current.slice(-199),
              message.data,
            ],
          };
        });

        setDirectError('');
        break;

      case 'dm.ack':
        pending.current.acknowledge(
          message.data.clientMessageId,
          message.data.conversationId,
        );
        break;

      case 'dm.error':
        pending.current.fail(
          message.data.clientMessageId ?? null,
        );
        setDirectError(message.data.message);
        break;
    }
  } catch {
    setError('Invalid server message');
  }
}
