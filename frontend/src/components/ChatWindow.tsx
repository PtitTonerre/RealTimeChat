import { useState } from 'react';
import { useMessageScroll } from '../hooks/useMessageScroll';
import type { ChatMessage, ReplyPreview, Room } from '../types/chat';
import { MessageInput } from './MessageInput';
import { ReplyReference } from './ReplyReference';
import './MessageScroll.css';

interface ChatWindowProps {
  room: Room;
  connected: boolean;
  currentUserId: string | null;
  messages: ChatMessage[];
  error: string;
  onSend: (content: string, replyToId?: string) => boolean;
}

export function ChatWindow({
  room,
  connected,
  currentUserId,
  messages,
  error,
  onSend,
}: ChatWindowProps) {
  const [replyState, setReplyState] = useState<{
    room: Room;
    message: ReplyPreview;
  } | null>(null);

  const replyingTo =
    replyState?.room === room ? replyState.message : null;

  const visibleMessages = messages.filter(
    (message) => message.room === room,
  );

  const {
    containerRef,
    unreadCount,
    handleScroll,
    scrollToBottom,
  } = useMessageScroll(
    `room:${room}`,
    visibleMessages.map((message) => message.id),
    [],
    visibleMessages
      .filter((message) => message.sender.id !== currentUserId)
      .map((message) => message.id),
  );

  function selectReply(message: ChatMessage): void {
    setReplyState({
      room,
      message: {
        id: message.id,
        content: message.content,
        sender: message.sender,
      },
    });
  }

  function navigateToMessage(id: string): void {
    const element = containerRef.current?.querySelector(
      `[data-message-id="${id}"]`,
    );

    element?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  }

  return (
    <main className="chat">
      <header className="chat-header">
        <h2># {room}</h2>

        <span>
          {connected ? '● Connected' : '○ Disconnected'}
        </span>
      </header>

      <div className="message-scroll-area">
        <section
          className="messages"
          ref={containerRef}
          onScroll={handleScroll}
          role="log"
          aria-label={`${room} message history`}
          aria-live="off"
        >
          {visibleMessages.length === 0 ? (
            <p className="empty">
              No messages yet. Say hello!
            </p>
          ) : (
            visibleMessages.map((message) => (
              <div
                key={message.id}
                className="message"
                data-message-id={message.id}
              >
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

                  <button
                    type="button"
                    className="reply-action"
                    onClick={() => selectReply(message)}
                  >
                    Reply
                  </button>
                </div>

                {message.replyTo && (
                  <ReplyReference
                    message={message.replyTo}
                    onNavigate={navigateToMessage}
                  />
                )}

                <div className="message-text">
                  {message.content}
                </div>
              </div>
            ))
          )}
        </section>

        {unreadCount > 0 && (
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

      {error && <p className="error">{error}</p>}

      <MessageInput
        room={room}
        connected={connected}
        replyingTo={replyingTo}
        onCancelReply={() => setReplyState(null)}
        onSend={onSend}
      />
    </main>
  );
}
