import { useState } from 'react';
import type { FormEvent } from 'react';
import type { ReplyPreview, Room } from '../types/chat';
import { ReplyReference } from './ReplyReference';

interface MessageInputProps {
  room: Room;
  connected: boolean;
  onSend: (content: string, replyToId?: string) => boolean;
  replyingTo?: ReplyPreview | null;
  onCancelReply?: () => void;
}

export function MessageInput({
  room,
  connected,
  onSend,
  replyingTo,
  onCancelReply,
}: MessageInputProps) {
  const [input, setInput] = useState('');

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (onSend(input, replyingTo?.id)) {
      setInput('');
      onCancelReply?.();
    }
  }

  return (
    <div className="reply-composer">
      {replyingTo && (
        <ReplyReference
          message={replyingTo}
          onCancel={onCancelReply}
        />
      )}

      <form className="message-form" onSubmit={handleSubmit}>
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder={
            replyingTo
              ? `Reply to ${replyingTo.sender.username}`
              : `Message #${room}`
          }
          maxLength={500}
          disabled={!connected}
        />

        <button
          type="submit"
          disabled={!connected || !input.trim()}
        >
          Send
        </button>
      </form>
    </div>
  );
}
