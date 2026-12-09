import { describe, expect, it } from 'vitest';
import { mergeLatestHistoryPage, mergeOlderHistoryPage } from '../../src/services/direct-message-state';
import type { DirectMessageHistoryPage } from '../../src/services/direct-message-state';
import type { DirectMessage, DirectMessagePage } from '../../src/types/direct-messages';

function message(
  id: string,
  sentAt = '2026-01-01T10:00:00.000Z',
): DirectMessage {
  return {
    id,
    conversationId: 'conversation-1',
    content: `Message ${id}`,
    sentAt,
    sender: {
      id: 'alice',
      username: 'Alice',
    },
  };
}

function page(
  messages: DirectMessage[],
  nextCursor: string | null = null,
): DirectMessagePage {
  return { messages, nextCursor };
}

function history(
  messages: DirectMessage[],
  nextCursor: string | null = null,
): DirectMessageHistoryPage {
  return {
    conversationId: 'conversation-1',
    messages,
    nextCursor,
  };
}

describe('direct message history state', () => {
  it('initializes the selected conversation', () => {
    const result = mergeLatestHistoryPage(
      null,
      'conversation-1',
      page([message('1')], 'cursor-1'),
    );

    expect(result).toEqual(
      history([message('1')], 'cursor-1'),
    );
  });

  it('preserves older messages when pages overlap', () => {
    const older = message(
      '1',
      '2026-01-01T09:00:00.000Z',
    );

    const newer = message(
      '3',
      '2026-01-01T11:00:00.000Z',
    );

    const result = mergeLatestHistoryPage(
      history([older, message('2')], 'older-cursor'),
      'conversation-1',
      page([message('2'), newer], 'new-cursor'),
    );

    expect(result.messages.map((item) => item.id))
      .toEqual(['1', '2', '3']);

    expect(result.nextCursor).toBe('older-cursor');
  });

  it('replaces disconnected history ranges', () => {
    const result = mergeLatestHistoryPage(
      history([message('1')], 'old-cursor'),
      'conversation-1',
      page([message('9')], 'new-cursor'),
    );

    expect(result.messages.map((item) => item.id))
      .toEqual(['9']);

    expect(result.nextCursor).toBe('new-cursor');
  });

  it('prepends older messages without duplicates', () => {
    const older = message(
      '1',
      '2026-01-01T09:00:00.000Z',
    );

    const result = mergeOlderHistoryPage(
      history([message('2')], 'cursor-2'),
      'conversation-1',
      'cursor-2',
      page([older, message('2')], 'cursor-1'),
    );

    expect(result?.messages.map((item) => item.id))
      .toEqual(['1', '2']);

    expect(result?.nextCursor).toBe('cursor-1');
  });

  it('ignores a stale pagination response', () => {
    const current = history(
      [message('3')],
      'current-cursor',
    );

    expect(
      mergeOlderHistoryPage(
        current,
        'conversation-1',
        'obsolete-cursor',
        page([message('1')]),
      ),
    ).toBe(current);

    expect(
      mergeOlderHistoryPage(
        current,
        'another-conversation',
        'current-cursor',
        page([message('1')]),
      ),
    ).toBe(current);
  });
});
