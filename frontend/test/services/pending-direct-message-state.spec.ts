import { describe, expect, it } from 'vitest';
import type { PendingDirectMessage } from '../../src/services/pending-direct-message-state';
import {
  failSendingMessages,
  removePendingMessage,
  setPendingStatus,
} from '../../src/services/pending-direct-message-state';

function createPending(
  id: string,
  status: PendingDirectMessage['status'] = 'sending',
  conversationId = 'conversation-1',
): PendingDirectMessage {
  return {
    clientMessageId: id,
    conversationId,
    content: `Message ${id}`,
    status,
    createdAt: '2026-01-01T10:00:00.000Z',
  };
}

describe('pending direct message state', () => {
  it('updates only the targeted message', () => {
    const items = [
      createPending('a'),
      createPending('b'),
    ];

    const result = setPendingStatus(items, 'a', 'sent');

    expect(result.map((item) => item.status))
      .toEqual(['sent', 'sending']);
  });

  it('checks the conversation when acknowledging', () => {
    const items = [createPending('a')];

    const result = setPendingStatus(
      items,
      'a',
      'sent',
      'another-conversation',
    );

    expect(result[0].status).toBe('sending');
  });

  it('fails only messages still sending', () => {
    const items = [
      createPending('a', 'sending'),
      createPending('b', 'sent'),
      createPending('c', 'failed'),
    ];

    const result = failSendingMessages(items);

    expect(result.map((item) => item.status))
      .toEqual(['failed', 'sent', 'failed']);
  });

  it('can fail a single message', () => {
    const items = [
      createPending('a'),
      createPending('b'),
    ];

    const result = failSendingMessages(items, 'a');

    expect(result.map((item) => item.status))
      .toEqual(['failed', 'sending']);
  });

  it('removes only the confirmed message', () => {
    const items = [
      createPending('a'),
      createPending('b'),
    ];

    const result = removePendingMessage(items, 'a');

    expect(result.map((item) => item.clientMessageId))
      .toEqual(['b']);
  });
});
