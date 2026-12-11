// @vitest-environment jsdom

import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DirectMessageThread } from '../../src/components/DirectMessageThread';
import type { PendingDirectMessage } from '../../src/hooks/usePendingDirectMessages';
import type { ReplyPreview } from '../../src/types/chat';
import type { DirectMessage } from '../../src/types/direct-messages';

const original: DirectMessage = {
  id: 'message-1',
  conversationId: 'conversation-1',
  content: 'Are you coming?',
  sentAt: '2026-12-09T10:00:00.000Z',
  sender: { id: 'bob', username: 'Bob' },
};

const replyTo: ReplyPreview = {
  id: original.id,
  content: original.content,
  sender: original.sender,
};

interface Options {
  messages?: DirectMessage[];
  pending?: PendingDirectMessage[];
  onSend?: (
    conversationId: string,
    content: string,
    replyToId?: string,
    replyTo?: ReplyPreview,
  ) => boolean;
}

function renderThread(options: Options = {}) {
  const onSend = vi.fn(options.onSend ?? (() => true));
  const onDraftChange = vi.fn();

  render(
    <DirectMessageThread
      connected
      selected={{
        id: 'conversation-1',
        createdAt: '2026-12-09T10:00:00.000Z',
        otherUser: original.sender,
        lastMessage: null,
      }}
      selectedId="conversation-1"
      messages={options.messages ?? [original]}
      pending={options.pending ?? []}
      cursor={null}
      loading={false}
      loadingOlder={false}
      error=""
      draft="My answer"
      onDraftChange={onDraftChange}
      onSend={onSend}
      onRetry={vi.fn()}
      onLoadOlder={vi.fn()}
    />,
  );

  return { onSend, onDraftChange };
}

afterEach(cleanup);

describe('DirectMessageThread - Reply', () => {
  it('sends the reply and clears the composer on success', () => {
    const { onSend, onDraftChange } = renderThread();

    fireEvent.click(screen.getByRole('button', { name: 'Reply' }));

    expect(screen.getByText('Replying to Bob')).toBeTruthy();
    expect(screen.getByPlaceholderText('Reply to Bob')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(onSend).toHaveBeenCalledWith(
      'conversation-1',
      'My answer',
      'message-1',
      replyTo,
    );
    expect(onDraftChange).toHaveBeenCalledWith('');
    expect(
      screen.queryByRole('button', { name: 'Cancel reply' }),
    ).toBeNull();
  });

  it('keeps the reply selected when sending fails', () => {
    const { onDraftChange } = renderThread({ onSend: () => false });

    fireEvent.click(screen.getByRole('button', { name: 'Reply' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(
      screen.getByRole('button', { name: 'Cancel reply' }),
    ).toBeTruthy();
    expect(onDraftChange).not.toHaveBeenCalled();
  });

  it('cancels the reply without clearing the draft', () => {
    const { onSend, onDraftChange } = renderThread();

    fireEvent.click(screen.getByRole('button', { name: 'Reply' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel reply' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(onSend).toHaveBeenCalledWith(
      'conversation-1',
      'My answer',
      undefined,
      undefined,
    );
    expect(onDraftChange).toHaveBeenCalledWith('');
  });

  it('shows quoted messages in saved and pending replies', () => {
    const saved: DirectMessage = {
      ...original,
      id: 'message-2',
      content: 'Sure!',
      replyToId: original.id,
      replyTo,
    };

    const pending: PendingDirectMessage = {
      clientMessageId: 'client-1',
      conversationId: 'conversation-1',
      content: 'I will be there.',
      status: 'failed',
      createdAt: '2026-12-09T10:01:00.000Z',
      replyToId: original.id,
      replyTo,
    };

    renderThread({ messages: [original, saved], pending: [pending] });

    const history = screen.getByRole('log');

    expect(within(history).getAllByText('Replying to Bob')).toHaveLength(2);
    expect(within(history).getByRole('button', { name: 'Retry' })).toBeTruthy();
  });
});
