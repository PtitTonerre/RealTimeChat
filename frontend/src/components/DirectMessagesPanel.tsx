import { useState } from 'react';
import { useDirectMessages } from '../hooks/useDirectMessages';
import type { PendingDirectMessage } from '../hooks/usePendingDirectMessages';
import type { DirectMessage } from '../types/direct-messages';
import type { ReplyPreview } from '../types/chat';
import { DirectMessagesSidebar } from './DirectMessagesSidebar';
import { DirectMessageThread } from './DirectMessageThread';

interface DirectMessagesPanelProps {
  connected: boolean;
  incoming: DirectMessage[];
  pending: PendingDirectMessage[];
  onRetry: (clientMessageId: string) => void;
  directError: string;
  onSend: (
    conversationId: string,
    content: string,
    replyToId?: string,
    replyTo?: ReplyPreview,
  ) => boolean;
}

export function DirectMessagesPanel({
  connected,
  incoming,
  pending,
  onRetry,
  directError,
  onSend,
}: DirectMessagesPanelProps) {
  const dm = useDirectMessages(incoming, connected);
  const [draft, setDraft] = useState('');

  function handleSelect(id: string): void {
    dm.selectConversation(id);
    setDraft('');
  }

  async function handleStart(userId: string): Promise<boolean> {
    const started = await dm.startConversation(userId);

    if (started) {
      setDraft('');
    }

    return started;
  }

  return (
    <main className="dm-panel">
      <DirectMessagesSidebar
        conversations={dm.conversations}
        selectedId={dm.selectedId}
        onSelect={handleSelect}
        onStart={handleStart}
      />

      <DirectMessageThread
        key={dm.selectedId ?? 'none'}
        connected={connected}
        selected={dm.selected}
        selectedId={dm.selectedId}
        messages={dm.messages}
        pending={pending}
        cursor={dm.cursor}
        loading={dm.loading}
        loadingOlder={dm.loadingOlder}
        error={dm.error || directError}
        draft={draft}
        onDraftChange={setDraft}
        onSend={onSend}
        onRetry={onRetry}
        onLoadOlder={dm.loadOlder}
      />
    </main>
  );
}
