import { useState } from 'react';
import type { FormEvent } from 'react';
import { searchUsers } from '../services/direct-messages';
import type { DirectConversation, DirectUser } from '../types/direct-messages';

interface Props {
  conversations: DirectConversation[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onStart: (userId: string) => Promise<boolean>;
}

export function DirectMessagesSidebar({
  conversations,
  selectedId,
  onSelect,
  onStart,
}: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<DirectUser[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [error, setError] = useState('');

  async function handleSearch(
    event: FormEvent<HTMLFormElement>,
  ): Promise<void> {
    event.preventDefault();

    const search = query.trim();

    if (search.length < 2 || searching) return;

    setSearching(true);
    setHasSearched(false);
    setResults([]);
    setError('');

    try {
      const users = await searchUsers(search);

      setResults(users);
      setHasSearched(true);
    } catch {
      setError('Could not search users.');
    } finally {
      setSearching(false);
    }
  }

  function handleQueryChange(value: string): void {
    setQuery(value);
    setResults([]);
    setHasSearched(false);
    setError('');
  }

  async function handleStart(userId: string): Promise<void> {
    if (await onStart(userId)) {
      handleQueryChange('');
    }
  }

  return (
    <aside className="dm-list">
      <h2>Private messages</h2>

      <form
        className="dm-search"
        onSubmit={(event) => void handleSearch(event)}
      >
        <input
          aria-label="Search users"
          placeholder="Find a user..."
          value={query}
          onChange={(event) =>
            handleQueryChange(event.target.value)
          }
          maxLength={20}
        />

        <button
          type="submit"
          disabled={searching || query.trim().length < 2}
        >
          {searching ? 'Searching...' : 'Search'}
        </button>
      </form>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {hasSearched && results.length === 0 && (
        <p className="dm-muted" role="status">
          No users found.
        </p>
      )}

      {results.length > 0 && (
        <div className="dm-results">
          {results.map((user) => (
            <button
              key={user.id}
              type="button"
              onClick={() => void handleStart(user.id)}
            >
              Start chat with {user.username}
            </button>
          ))}
        </div>
      )}

      <p className="sidebar-label">CONVERSATIONS</p>

      {conversations.length === 0 && (
        <p className="dm-muted">
          No conversations yet.
        </p>
      )}

      {conversations.map((conversation) => (
        <button
          key={conversation.id}
          type="button"
          className={
            selectedId === conversation.id
              ? 'dm-item active'
              : 'dm-item'
          }
          onClick={() => onSelect(conversation.id)}
        >
          <strong>
            {conversation.otherUser.username}
          </strong>

          <small>
            {conversation.lastMessage?.content ??
              'Start a conversation'}
          </small>
        </button>
      ))}
    </aside>
  );
}
