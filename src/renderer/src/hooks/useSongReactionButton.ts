import { AppUpdateContext } from '@renderer/contexts/AppUpdateContext';
import {
  cancelHoverContextMenuClose,
  scheduleHoverContextMenuClose
} from '@renderer/other/contextMenuHoverController';
import { store } from '@renderer/store/store';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState
} from 'react';
import { useTranslation } from 'react-i18next';

const OUTBOUND_DEBOUNCE_MS = 220;
const HOVER_OPEN_DELAY_MS = 400;
const HOVER_CLOSE_DELAY_MS = 180;
const ESTIMATED_REACTION_MENU_HEIGHT = 96;

interface UseSongReactionButtonOptions {
  songId?: number;
  reaction?: SongReaction;
  disabled?: boolean;
  onCommitReaction: (nextReaction: SongReaction) => void | Promise<unknown>;
}

interface OptimisticReactionState {
  songId?: number;
  reaction: SongReaction;
}

/**
 * Coordinates instant optimistic UI updates, debounced single-click outbound commits,
 * double-click-to-dislike, and hover / right-click reaction context menus.
 */
export function useSongReactionButton({
  songId,
  reaction = 'neutral',
  disabled = false,
  onCommitReaction
}: UseSongReactionButtonOptions) {
  const { updateContextMenuData } = useContext(AppUpdateContext);
  const { t } = useTranslation();

  const [optimistic, setOptimistic] = useState<OptimisticReactionState | null>(null);
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hoverOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCommitRef = useRef<(() => void) | null>(null);
  const onCommitRef = useRef(onCommitReaction);
  const isMountedRef = useRef(true);

  onCommitRef.current = onCommitReaction;

  const displayedReaction: SongReaction =
    optimistic && optimistic.songId === songId ? optimistic.reaction : reaction;

  const clearHoverOpenTimer = useCallback(() => {
    if (hoverOpenTimerRef.current !== null) {
      clearTimeout(hoverOpenTimerRef.current);
      hoverOpenTimerRef.current = null;
    }
  }, []);

  const clearPendingTimer = useCallback(() => {
    if (clickTimerRef.current !== null) {
      clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    pendingCommitRef.current = null;
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearHoverOpenTimer();
      if (clickTimerRef.current !== null) {
        clearTimeout(clickTimerRef.current);
        clickTimerRef.current = null;
      }
      const flush = pendingCommitRef.current;
      pendingCommitRef.current = null;
      flush?.();
    };
  }, [clearHoverOpenTimer, songId]);

  const commitReaction = useCallback(
    (targetReaction: SongReaction) => {
      pendingCommitRef.current = null;
      void (async () => {
        try {
          await onCommitRef.current(targetReaction);
        } catch {
          // Commit errors are handled/notified by the caller; optimistic state still clears below.
        } finally {
          if (isMountedRef.current) {
            setOptimistic((prev) =>
              prev && prev.songId === songId && prev.reaction === targetReaction ? null : prev
            );
          }
        }
      })();
    },
    [songId]
  );

  const selectReactionImmediately = useCallback(
    (targetReaction: SongReaction) => {
      clearPendingTimer();
      clearHoverOpenTimer();
      cancelHoverContextMenuClose();
      setOptimistic({ songId, reaction: targetReaction });
      commitReaction(targetReaction);
    },
    [clearHoverOpenTimer, clearPendingTimer, commitReaction, songId]
  );

  const buildReactionMenuItems = useCallback(
    (currentReaction: SongReaction): ContextMenuItem[] => [
      {
        label: t('song.reactionLike'),
        iconName: 'favorite',
        iconClassName: 'material-icons-round-outlined mr-4 text-xl',
        isDisabled: currentReaction === 'liked',
        handlerFunction: () => selectReactionImmediately('liked')
      },
      {
        label: t('song.reactionDislike'),
        iconName: 'heart_broken',
        iconClassName: 'material-icons-round-outlined mr-4 text-xl',
        isDisabled: currentReaction === 'disliked',
        handlerFunction: () => selectReactionImmediately('disliked')
      },
      {
        label: t('song.reactionNeutral'),
        iconName: 'remove_circle_outline',
        iconClassName: 'material-icons-round-outlined mr-4 text-xl',
        isDisabled: currentReaction === 'neutral',
        handlerFunction: () => selectReactionImmediately('neutral')
      }
    ],
    [selectReactionImmediately, t]
  );

  const closeHoverMenuIfOpen = useCallback(() => {
    if (store.state.contextMenuData.isVisible && store.state.contextMenuData.isHoverTriggered) {
      updateContextMenuData(false);
    }
  }, [updateContextMenuData]);

  const handleClick = useCallback(
    (
      e?: ReactMouseEvent<HTMLButtonElement, MouseEvent> | ReactKeyboardEvent<HTMLButtonElement>
    ) => {
      e?.stopPropagation?.();
      if (disabled) return;

      clearHoverOpenTimer();
      closeHoverMenuIfOpen();

      // Ignore the 2nd click of a browser double-click; handleDoubleClick takes over.
      if (e && 'detail' in e && e.detail >= 2) return;

      const isKeyboardActivation = e && 'detail' in e && e.detail === 0;
      const nextReaction: SongReaction = displayedReaction === 'neutral' ? 'liked' : 'neutral';

      clearPendingTimer();
      setOptimistic({ songId, reaction: nextReaction });

      if (isKeyboardActivation) {
        commitReaction(nextReaction);
        return;
      }

      // If rapid clicks returned to the persisted state before committing, no outbound call is needed.
      if (nextReaction === reaction) {
        setOptimistic(null);
        return;
      }

      const runCommit = () => commitReaction(nextReaction);
      pendingCommitRef.current = runCommit;
      clickTimerRef.current = setTimeout(() => {
        clickTimerRef.current = null;
        runCommit();
      }, OUTBOUND_DEBOUNCE_MS);
    },
    [
      clearHoverOpenTimer,
      clearPendingTimer,
      closeHoverMenuIfOpen,
      commitReaction,
      disabled,
      displayedReaction,
      reaction,
      songId
    ]
  );

  const handleDoubleClick = useCallback(
    (e?: ReactMouseEvent<HTMLButtonElement, MouseEvent>) => {
      e?.stopPropagation?.();
      if (disabled) return;

      clearHoverOpenTimer();
      closeHoverMenuIfOpen();
      clearPendingTimer();

      if (reaction === 'disliked') {
        setOptimistic(null);
        return;
      }

      setOptimistic({ songId, reaction: 'disliked' });
      commitReaction('disliked');
    },
    [
      clearHoverOpenTimer,
      clearPendingTimer,
      closeHoverMenuIfOpen,
      commitReaction,
      disabled,
      reaction,
      songId
    ]
  );

  const handleContextMenu = useCallback(
    (e: ReactMouseEvent<HTMLButtonElement, MouseEvent>) => {
      e.preventDefault();
      e.stopPropagation();
      if (disabled) return;

      clearHoverOpenTimer();
      cancelHoverContextMenuClose();
      updateContextMenuData(
        true,
        buildReactionMenuItems(displayedReaction),
        e.pageX,
        e.pageY,
        undefined,
        { isHoverTriggered: false }
      );
    },
    [
      buildReactionMenuItems,
      clearHoverOpenTimer,
      disabled,
      displayedReaction,
      updateContextMenuData
    ]
  );

  const handleMouseEnter = useCallback(
    (e: ReactMouseEvent<HTMLButtonElement, MouseEvent>) => {
      if (disabled) return;

      cancelHoverContextMenuClose();
      clearHoverOpenTimer();

      const rect = e.currentTarget.getBoundingClientRect();
      const x = rect.left;
      const y =
        rect.bottom + ESTIMATED_REACTION_MENU_HEIGHT > window.innerHeight ? rect.top : rect.bottom;
      const items = buildReactionMenuItems(displayedReaction);

      hoverOpenTimerRef.current = setTimeout(() => {
        hoverOpenTimerRef.current = null;
        updateContextMenuData(true, items, x, y, undefined, { isHoverTriggered: true });
      }, HOVER_OPEN_DELAY_MS);
    },
    [
      buildReactionMenuItems,
      clearHoverOpenTimer,
      disabled,
      displayedReaction,
      updateContextMenuData
    ]
  );

  const handleMouseLeave = useCallback(() => {
    clearHoverOpenTimer();
    if (store.state.contextMenuData.isVisible && store.state.contextMenuData.isHoverTriggered) {
      scheduleHoverContextMenuClose(HOVER_CLOSE_DELAY_MS, () => updateContextMenuData(false));
    }
  }, [clearHoverOpenTimer, updateContextMenuData]);

  return {
    displayedReaction,
    handleClick,
    handleDoubleClick,
    handleContextMenu,
    handleMouseEnter,
    handleMouseLeave
  };
}
