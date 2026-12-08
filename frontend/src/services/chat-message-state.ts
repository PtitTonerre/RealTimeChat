import type { ChatMessage, Room } from '../types/chat';

export function appendChatMessage(
  messages: ChatMessage[],
  incoming: ChatMessage,
): ChatMessage[] {
  if (messages.some((message) => message.id === incoming.id)) {
    return messages;
  }

  return [...messages, incoming];
}

export function mergeChatHistory(
  messages: ChatMessage[],
  room: Room,
  history: ChatMessage[],
): ChatMessage[] {
  const otherRooms = messages.filter(
    (message) => message.room !== room,
  );

  const currentRoom = messages.filter(
    (message) => message.room === room,
  );

  const unique = new Map(
    [...history, ...currentRoom].map(
      (message) => [message.id, message],
    ),
  );

  const sorted = [...unique.values()].sort(
    (a, b) =>
      a.sentAt.localeCompare(b.sentAt) ||
      a.id.localeCompare(b.id),
  );

  return [...otherRooms, ...sorted];
}
