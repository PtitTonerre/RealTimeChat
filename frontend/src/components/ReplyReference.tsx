import type { ReplyPreview } from '../types/chat';
import './ReplyReference.css';

interface Props {
  message: ReplyPreview;
  onCancel?: () => void;
  onNavigate?: (id: string) => void;
}

export function ReplyReference({
  message,
  onCancel,
  onNavigate,
}: Props) {
  return (
    <div className="reply-reference">
      <div className="reply-reference-content">
        {onNavigate ? (
          <button
            type="button"
            className="reply-reference-author"
            onClick={() => onNavigate(message.id)}
          >
            Replying to {message.sender.username}
          </button>
        ) : (
          <strong className="reply-reference-author">
            Replying to {message.sender.username}
          </strong>
        )}

        <p className="reply-reference-text">
          {message.content}
        </p>
      </div>

      {onCancel && (
        <button
          type="button"
          className="reply-reference-cancel"
          onClick={onCancel}
          aria-label="Cancel reply"
          title="Cancel reply"
        >
          ×
        </button>
      )}
    </div>
  );
}
