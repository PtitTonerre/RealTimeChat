import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

const BOTTOM_THRESHOLD = 80;

interface ScrollSnapshot {
  conversationId: string | null;
  savedIds: string[];
  height: number;
}

export function useMessageScroll(
  conversationId: string | null,
  savedMessageIds: string[],
  pendingMessageIds: string[],
  incomingMessageIds: string[],
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const snapshotRef = useRef<ScrollSnapshot | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const savedSignature = savedMessageIds.join('\u0000');
  const pendingSignature = pendingMessageIds.join('\u0000');
  const incomingSignature = incomingMessageIds.join('\u0000');

  const isAtBottom = useCallback((element: HTMLDivElement) => {
    return (
      element.scrollHeight -
        element.scrollTop -
        element.clientHeight <= BOTTOM_THRESHOLD
    );
  }, []);

  const scrollToBottom = useCallback(() => {
    const element = containerRef.current;
    if (!element) return;

    element.scrollTop = element.scrollHeight;
    atBottomRef.current = true;
    setUnreadCount(0);
  }, []);

  const handleScroll = useCallback(() => {
    const element = containerRef.current;
    if (!element) return;

    atBottomRef.current = isAtBottom(element);

    if (atBottomRef.current) {
      setUnreadCount(0);
    }
  }, [isAtBottom]);

  useLayoutEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const savedIds = savedSignature
      ? savedSignature.split('\u0000')
      : [];

    const incomingIds = incomingSignature
      ? incomingSignature.split('\u0000')
      : [];

    const previous = snapshotRef.current;

    if (
      !previous ||
      previous.conversationId !== conversationId
    ) {
      element.scrollTop = element.scrollHeight;
      atBottomRef.current = true;
      setUnreadCount(0);

      snapshotRef.current = {
        conversationId,
        savedIds,
        height: element.scrollHeight,
      };

      return;
    }

    const previousFirst = previous.savedIds[0];
    const previousLast = previous.savedIds.at(-1);

    const firstIndex = previousFirst
      ? savedIds.indexOf(previousFirst)
      : -1;

    const lastIndex = previousLast
      ? savedIds.indexOf(previousLast)
      : -1;

    const prepended =
      firstIndex > 0 && lastIndex >= 0;

    // Preserve the reading position when older
    // messages are inserted above the viewport.
    if (prepended && !atBottomRef.current) {
      element.scrollTop +=
        element.scrollHeight - previous.height;
    }

    // Only count saved messages appended after
    // the previously known newest message.
    // Pending messages never increase the counter.
    const appendedIds =
      lastIndex >= 0
        ? savedIds.slice(lastIndex + 1)
        : [];

    const incomingSet = new Set(incomingIds);

    const newCount = appendedIds.filter(
      (id) => incomingSet.has(id),
    ).length;

    if (atBottomRef.current) {
      element.scrollTop = element.scrollHeight;
      setUnreadCount(0);
    } else if (newCount > 0) {
      setUnreadCount((count) => count + newCount);
    }

    snapshotRef.current = {
      conversationId,
      savedIds,
      height: element.scrollHeight,
    };
  }, [
    conversationId,
    savedSignature,
    pendingSignature,
    incomingSignature,
  ]);

  return {
    containerRef,
    unreadCount,
    handleScroll,
    scrollToBottom,
  };
}
