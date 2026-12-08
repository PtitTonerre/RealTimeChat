import type { FormEvent } from 'react';
import { useMessageScroll } from '../hooks/useMessageScroll';
import type { PendingDirectMessage } from '../hooks/usePendingDirectMessages';
import type { DirectConversation, DirectMessage } from '../types/direct-messages';
import './MessageScroll.css';

interface Props {
  connected: boolean;
  selected: DirectConversation | undefined;
  selectedId: string | null;
  messages: DirectMessage[];
  pending: PendingDirectMessage[];
  cursor: string | null;
  loading: boolean;
  loadingOlder: boolean;
  error: string;
  draft: string;
  onDraftChange: (value: string) => void;
  onSend: (conversationId: string, content: string) => boolean;
  onRetry: (clientMessageId: string) => void;
  onLoadOlder: () => void | Promise<void>;
}

export function DirectMessageThread({
  connected,
  selected,
  selectedId,
  messages,
  pending,
  cursor,
  loading,
  loadingOlder,
  error,
  draft,
  onDraftChange,
  onSend,
  onRetry,
  onLoadOlder,
}: Props) {
  const savedClientIds = new Set(
    messages.map((message) => message.clientMessageId),
  );

  const visiblePending = pending.filter(
    (message) =>
      message.conversationId === selectedId &&
      !savedClientIds.has(message.clientMessageId),
  );

  const {
    containerRef,
    unreadCount,
    handleScroll,
    scrollToBottom,
  } = useMessageScroll(
    selectedId ? `dm:${selectedId}` : null,
    messages.map((message) => message.id),
    visiblePending.map((message) => message.clientMessageId),
    messages
      .filter(
        (message) =>
          message.sender.id === selected?.otherUser.id,
      )
      .map((message) => message.id),
  );

  function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (selectedId && onSend(selectedId, draft)) {
      onDraftChange('');
    }
  }

  const emptyMessage = !selectedId
    ? 'Search for someone or choose a conversation.'
    : loading
      ? 'Loading messages...'
      : 'No messages yet. Say hello!';

  const hasMessages =
    messages.length > 0 || visiblePending.length > 0;

  return (
    <section className="dm-thread">
      <header className="chat-header">
        <h2>
          {selected
            ? `@ ${selected.otherUser.username}`
            : 'Select a conversation'}
        </h2>

        <span>
          {connected ? '● Connected' : '○ Disconnected'}
        </span>
      </header>

      <div className="message-scroll-area">
        <div
          className="messages"
          ref={containerRef}
          onScroll={handleScroll}
          role="log"
          aria-label="Private message history"
          aria-live="off"
        >
          {selectedId && cursor && (
            <button
              type="button"
              className="dm-older"
              onClick={() => void onLoadOlder()}
              disabled={loading || loadingOlder}
            >
              {loadingOlder
                ? 'Loading...'
                : 'Load older messages'}
            </button>
          )}

          {!hasMessages ? (
            <p className="empty">{emptyMessage}</p>
          ) : (
            messages.map((message) => (
              <div className="message" key={message.id}>
                <div className="message-meta">
                  <strong>{message.sender.username}</strong>

                  <time dateTime={message.sentAt}>
                    {new Date(message.sentAt).toLocaleTimeString(
                      undefined,
                      {
                        hour: '2-digit',
                        minute: '2-digit',
                      },
                    )}
                  </time>
                </div>

                <div className="message-text">
                  {message.content}
                </div>
              </div>
            ))
          )}

          {visiblePending.map((message) => (
            <div
              className="message"
              key={message.clientMessageId}
            >
              <div className="message-meta">
                <strong>You</strong>

                <span aria-live="polite">
                  {message.status === 'sending'
                    ? 'Sending…'
                    : message.status === 'sent'
                      ? 'Sent'
                      : 'Not confirmed'}
                </span>
              </div>

              <div className="message-text">
                {message.content}
              </div>

              {message.status === 'failed' && (
                <button
                  type="button"
                  disabled={!connected}
                  onClick={() =>
                    onRetry(message.clientMessageId)
                  }
                >
                  Retry
                </button>
              )}
            </div>
          ))}
        </div>

        {selectedId && unreadCount > 0 && (
          <button
            type="button"
            className="new-messages-button"
            onClick={scrollToBottom}
            aria-label={`Jump to ${unreadCount} new messages`}
          >
            {unreadCount === 1
              ? '1 new message'
              : `${unreadCount} new messages`}
            <span aria-hidden="true">↓</span>
          </button>
        )}
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <form className="message-form" onSubmit={handleSend}>
        <input
          aria-label="Private message"
          placeholder={
            connected
              ? 'Write a private message...'
              : 'Offline — write your message...'
          }
          value={draft}
          onChange={(event) =>
            onDraftChange(event.target.value)
          }
          maxLength={500}
          disabled={!selectedId}
        />

        <button
          type="submit"
          disabled={
            !connected ||
            !selectedId ||
            !draft.trim()
          }
        >
          Send
        </button>
      </form>
    </section>
  );
}
