import { useEffect, useRef, useState } from 'react';
import { WS_URL } from '../config/app.config';
import { createChatSocket } from '../services/chat-socket';
import { handleChatServerEvent } from '../services/chat-event-handler';
import type { IdentityState } from '../services/chat-event-handler';
import { messagesForUser } from '../services/direct-message-state';
import type { ScopedDirectMessages } from '../services/direct-message-state';
import type { ChatMessage, Room } from '../types/chat';
import type { usePendingDirectMessages } from './usePendingDirectMessages';

type ChatSocket = ReturnType<typeof createChatSocket>;
type PendingManager = ReturnType<typeof usePendingDirectMessages>;

export function useChatConnection(
  userId: string | null,
  checkingSession: boolean,
  onSessionInvalid: () => void,
  pending: PendingManager,
) {
  const scope = userId ?? 'guest';
  const socketRef = useRef<ChatSocket | null>(null);
  const desiredRoom = useRef<Room>('general');
  const pendingRef = useRef(pending);

  const [connected, setConnected] = useState(false);
  const [identityState, setIdentity] = useState<IdentityState>({
    scope: '',
    sender: null,
  });
  const [room, setRoom] = useState<Room>('general');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState('');
  const [directError, setDirectError] = useState('');
  const [dmState, setDmState] = useState<ScopedDirectMessages>({
    userId: null,
    messages: [],
  });

  const identity =
    identityState.scope === scope
      ? identityState.sender
      : null;

  useEffect(() => {
    pendingRef.current = pending;
  }, [pending]);

  useEffect(() => {
    if (checkingSession) return;

    let firstOpen = true;
    let connection: ChatSocket | null = null;

    connection = createChatSocket(WS_URL, {
      onOpen: () => {
        setConnected(true);
        setIdentity({ scope, sender: null });
        setError('');
        setDirectError('');

        if (!firstOpen) return;

        firstOpen = false;
        desiredRoom.current = 'general';
        setRoom('general');
        setMessages([]);
        setDmState({ userId, messages: [] });
      },

      onMessage: (raw) => {
        handleChatServerEvent(raw, {
          userId,
          scope,
          desiredRoom,
          pending: pendingRef,
          setConnected,
          setIdentity,
          setRoom,
          setMessages,
          setDmState,
          setError,
          setDirectError,
          send: (event, data) =>
            connection?.send(event, data) ?? false,
          stop: () => connection?.stop(),
          onSessionInvalid,
        });
      },

      onClose: () => {
        pendingRef.current.disconnected();
        setConnected(false);
        setIdentity({ scope, sender: null });
      },

      onRetry: () => {
        setError(
          'Connexion interrompue : reconnexion automatique...',
        );
        setDirectError(
          'Connexion interrompue : reconnexion...',
        );
      },

      onRejected: (reason) => {
        if (
          reason === 'Invalid session' ||
          reason === 'Session expired'
        ) {
          onSessionInvalid();
          return;
        }

        setError(
          `Connexion refusée : ${reason || 'erreur inconnue'}`,
        );
        setDirectError('Connexion refusée.');
      },
    });

    socketRef.current = connection;

    return () => {
      connection?.stop();

      if (socketRef.current === connection) {
        socketRef.current = null;
      }
    };
  }, [userId, checkingSession, onSessionInvalid, scope]);

  function sendEvent(
    event: string,
    data: unknown,
  ): boolean {
    if (!identity) return false;

    return socketRef.current?.send(event, data) ?? false;
  }

  function joinRoom(nextRoom: Room): void {
    if (sendEvent('chat.join', nextRoom)) {
      desiredRoom.current = nextRoom;
    }
  }

  return {
    connected,
    identity,
    room,
    messages,
    error,
    directMessages: messagesForUser(dmState, userId),
    directError,
    setDirectError,
    sendEvent,
    joinRoom,
  };
}
