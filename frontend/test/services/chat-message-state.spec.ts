import { describe, expect, it } from 'vitest';
import { appendChatMessage, mergeChatHistory } from '../../src/services/chat-message-state';
import type { ChatMessage, Room } from '../../src/types/chat';

function createMessage(
  id: string,
  room: Room = 'general',
  sentAt = '2026-01-01T10:00:00.000Z',
): ChatMessage {
  return {
    id,
    room,
    content: `Message ${id}`,
    sentAt,
    sender: {
      id: 'alice',
      username: 'Alice',
    },
  };
}

describe('chat-message-state', () => {
  it('appends a new message', () => {
    const existing = createMessage('1');
    const incoming = createMessage('2');

    expect(
      appendChatMessage([existing], incoming),
    ).toEqual([existing, incoming]);
  });

  it('ignores a message already received', () => {
    const existing = [createMessage('1')];

    expect(
      appendChatMessage(existing, createMessage('1')),
    ).toBe(existing);
  });

  it('merges history without duplicates and sorts it', () => {
    const newer = createMessage(
      '2',
      'general',
      '2026-01-01T12:00:00.000Z',
    );

    const older = createMessage(
      '1',
      'general',
      '2026-01-01T10:00:00.000Z',
    );

    const result = mergeChatHistory(
      [newer],
      'general',
      [older, newer],
    );

    expect(result.map((message) => message.id))
      .toEqual(['1', '2']);
  });

  it('preserves messages from other rooms', () => {
    const gaming = createMessage('gaming-1', 'gaming');
    const general = createMessage('general-1');

    const result = mergeChatHistory(
      [gaming],
      'general',
      [general],
    );

    expect(result).toEqual([gaming, general]);
  });

  it('keeps already received messages when history overlaps', () => {
    const liveMessage = createMessage('1');
    const historicalMessage = {
      ...liveMessage,
      content: 'Older snapshot',
    };

    const result = mergeChatHistory(
      [liveMessage],
      'general',
      [historicalMessage],
    );

    expect(result).toEqual([liveMessage]);
  });

  it('sorts equal timestamps by message ID', () => {
    const result = mergeChatHistory(
      [],
      'general',
      [
        createMessage('b'),
        createMessage('a'),
      ],
    );

    expect(result.map((message) => message.id))
      .toEqual(['a', 'b']);
  });
});
