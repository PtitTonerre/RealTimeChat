import { useChatConnection } from './useChatConnection';
import { usePendingDirectMessages } from './usePendingDirectMessages';
import type { PendingDirectMessage } from './usePendingDirectMessages';

export function useChat(
  userId: string | null,
  checkingSession: boolean,
  onSessionInvalid: () => void,
) {
  const pending = usePendingDirectMessages(userId);

  const connection = useChatConnection(
    userId,
    checkingSession,
    onSessionInvalid,
    pending,
  );

  const {
    identity,
    sendEvent,
    setDirectError,
  } = connection;

  function changeUsername(username: string): boolean {
    return sendEvent(
      'chat.set_username',
      username.trim(),
    );
  }

  function sendMessage(content: string): boolean {
    const text = content.trim();

    return text.length > 0 && text.length <= 500
      ? sendEvent('chat.message', text)
      : false;
  }

  function dispatchDirectMessage(
    message: PendingDirectMessage,
  ): boolean {
    return sendEvent('dm.send', {
      conversationId: message.conversationId,
      content: message.content,
      clientMessageId: message.clientMessageId,
    });
  }

  function retryDirectMessage(id: string): void {
    if (!userId || identity?.id !== userId) return;

    pending.retry(id, dispatchDirectMessage);
  }

  function sendDirectMessage(
    conversationId: string,
    content: string,
  ): boolean {
    const text = content.trim();

    if (
      !userId ||
      identity?.id !== userId ||
      !conversationId ||
      !text ||
      text.length > 500
    ) {
      return false;
    }

    setDirectError('');

    return pending.enqueue(
      conversationId,
      text,
      dispatchDirectMessage,
    );
  }

  return {
    connected: connection.connected,
    identity,
    room: connection.room,
    messages: connection.messages,
    error: connection.error,
    joinRoom: connection.joinRoom,
    changeUsername,
    sendMessage,
    directMessages: connection.directMessages,
    directError: connection.directError,
    sendDirectMessage,
    retryDirectMessage,
    pendingDirectMessages: pending.pendingDirectMessages,
  };
}
