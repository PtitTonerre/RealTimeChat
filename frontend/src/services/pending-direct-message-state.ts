import type { ReplyPreview } from '../types/chat';

export type DeliveryStatus = 'sending' | 'sent' | 'failed';

export interface PendingDirectMessage {
  clientMessageId: string;
  conversationId: string;
  content: string;
  status: DeliveryStatus;
  createdAt: string;
  replyToId?: string;
  replyTo?: ReplyPreview;
}

export type PendingMessages = PendingDirectMessage[];

export function setPendingStatus(
  items: PendingMessages,
  id: string,
  status: DeliveryStatus,
  conversationId?: string,
): PendingMessages {
  return items.map((item) =>
    item.clientMessageId === id &&
    (conversationId === undefined ||
      item.conversationId === conversationId)
      ? { ...item, status }
      : item,
  );
}

export function failSendingMessages(
  items: PendingMessages,
  id?: string,
): PendingMessages {
  return items.map((item) =>
    item.status === 'sending' &&
    (id === undefined || item.clientMessageId === id)
      ? { ...item, status: 'failed' }
      : item,
  );
}

export function removePendingMessage(
  items: PendingMessages,
  id: string,
): PendingMessages {
  return items.filter(
    (item) => item.clientMessageId !== id,
  );
}
