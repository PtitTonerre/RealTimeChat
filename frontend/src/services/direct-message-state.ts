import type { DirectMessage, DirectMessagePage } from '../types/direct-messages';

export interface ScopedDirectMessages {
  userId: string | null;
  messages: DirectMessage[];
}

export interface DirectMessageHistoryPage
  extends DirectMessagePage {
  conversationId: string;
}

export function messagesForUser(
  state: ScopedDirectMessages,
  userId: string | null,
): DirectMessage[] {
  return userId && state.userId === userId
    ? state.messages
    : [];
}

export function mergeDirectMessages(
  ...groups: DirectMessage[][]
): DirectMessage[] {
  const unique = new Map<string, DirectMessage>();

  for (const group of groups) {
    for (const message of group) {
      unique.set(message.id, message);
    }
  }

  return [...unique.values()].sort(
    (a, b) =>
      a.sentAt.localeCompare(b.sentAt) ||
      a.id.localeCompare(b.id),
  );
}

export function mergeLatestHistoryPage(
  previous: DirectMessageHistoryPage | null,
  conversationId: string,
  result: DirectMessagePage,
): DirectMessageHistoryPage {
  const latest = { conversationId, ...result };

  if (previous?.conversationId !== conversationId) {
    return latest;
  }

  const knownIds = new Set(
    previous.messages.map((message) => message.id),
  );

  const overlaps = result.messages.some(
    (message) => knownIds.has(message.id),
  );

  if (!overlaps) return latest;

  return {
    ...previous,
    messages: mergeDirectMessages(
      previous.messages,
      result.messages,
    ),
  };
}

export function mergeOlderHistoryPage(
  previous: DirectMessageHistoryPage | null,
  conversationId: string,
  cursor: string,
  result: DirectMessagePage,
): DirectMessageHistoryPage | null {
  if (
    previous?.conversationId !== conversationId ||
    previous.nextCursor !== cursor
  ) {
    return previous;
  }

  return {
    conversationId,
    messages: mergeDirectMessages(
      result.messages,
      previous.messages,
    ),
    nextCursor: result.nextCursor,
  };
}
