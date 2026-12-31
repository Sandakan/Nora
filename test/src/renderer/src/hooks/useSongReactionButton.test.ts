import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { stateSlots, refSlots, mockUpdateContextMenuData, mockStoreState } = vi.hoisted(() => ({
  stateSlots: [] as unknown[],
  refSlots: [] as Array<{ current: unknown }>,
  mockUpdateContextMenuData: vi.fn(),
  mockStoreState: {
    contextMenuData: {
      isVisible: false,
      menuItems: [] as ContextMenuItem[],
      pageX: 0,
      pageY: 0,
      isHoverTriggered: false
    }
  }
}));
let stateIdx = 0;
let refIdx = 0;

function resetHookSlots() {
  stateSlots.length = 0;
  refSlots.length = 0;
  stateIdx = 0;
  refIdx = 0;
}

function beginRender() {
  stateIdx = 0;
  refIdx = 0;
}

vi.mock('react', () => ({
  createContext: (val: unknown) => val,
  useCallback: (fn: unknown) => fn,
  useContext: () => ({ updateContextMenuData: mockUpdateContextMenuData }),
  useEffect: vi.fn(),
  useRef: <T>(initial: T) => {
    const idx = refIdx++;
    if (!(idx in refSlots)) {
      refSlots[idx] = { current: initial };
    }
    return refSlots[idx];
  },
  useState: <T>(initial: T) => {
    const idx = stateIdx++;
    if (!(idx in stateSlots)) {
      stateSlots[idx] = initial;
    }
    const setState = (next: T | ((prev: T) => T)) => {
      stateSlots[idx] =
        typeof next === 'function' ? (next as (prev: T) => T)(stateSlots[idx] as T) : next;
    };
    return [stateSlots[idx] as T, setState] as const;
  }
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key
  })
}));

vi.mock('@renderer/contexts/AppUpdateContext', () => ({
  AppUpdateContext: {}
}));

vi.mock('@renderer/store/store', () => ({
  store: {
    state: mockStoreState
  }
}));

import { useSongReactionButton } from '@renderer/hooks/useSongReactionButton';
import { cancelHoverContextMenuClose } from '@renderer/other/contextMenuHoverController';

describe('useSongReactionButton', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    resetHookSlots();
    mockStoreState.contextMenuData = {
      isVisible: false,
      menuItems: [],
      pageX: 0,
      pageY: 0,
      isHoverTriggered: false
    };
    (globalThis.window as unknown as { innerHeight: number }).innerHeight = 800;
  });

  afterEach(() => {
    cancelHoverContextMenuClose();
    vi.useRealTimers();
  });

  it('updates displayedReaction immediately on single click while debouncing outbound commit', () => {
    const onCommitReaction = vi.fn();

    const useTestHook = (reaction: SongReaction) => {
      beginRender();
      return useSongReactionButton({
        songId: 1,
        reaction,
        onCommitReaction
      });
    };

    const initial = useTestHook('neutral');
    expect(initial.displayedReaction).toBe('neutral');

    initial.handleClick();
    expect(useTestHook('neutral').displayedReaction).toBe('liked');
    expect(onCommitReaction).not.toHaveBeenCalled();

    vi.advanceTimersByTime(220);
    expect(onCommitReaction).toHaveBeenCalledTimes(1);
    expect(onCommitReaction).toHaveBeenCalledWith('liked');
  });

  it('cancels pending outbound commit and marks disliked immediately on double click', () => {
    const onCommitReaction = vi.fn();

    const useTestHook = (reaction: SongReaction) => {
      beginRender();
      return useSongReactionButton({
        songId: 1,
        reaction,
        onCommitReaction
      });
    };

    const hook = useTestHook('neutral');
    hook.handleClick({ detail: 1 } as never);
    expect(useTestHook('neutral').displayedReaction).toBe('liked');

    const hookAfterFirstClick = useTestHook('neutral');
    hookAfterFirstClick.handleClick({ detail: 2 } as never);
    hookAfterFirstClick.handleDoubleClick();

    expect(useTestHook('neutral').displayedReaction).toBe('disliked');
    vi.advanceTimersByTime(300);

    expect(onCommitReaction).toHaveBeenCalledTimes(1);
    expect(onCommitReaction).toHaveBeenCalledWith('disliked');
  });

  it('clears disliked on single click and keeps disliked on double click without outbound IPC', () => {
    const onCommitReaction = vi.fn();

    const useTestHook = (reaction: SongReaction) => {
      beginRender();
      return useSongReactionButton({
        songId: 2,
        reaction,
        onCommitReaction
      });
    };

    const hook = useTestHook('disliked');
    hook.handleClick({ detail: 1 } as never);
    expect(useTestHook('disliked').displayedReaction).toBe('neutral');

    useTestHook('disliked').handleClick({ detail: 2 } as never);
    useTestHook('disliked').handleDoubleClick();
    expect(useTestHook('disliked').displayedReaction).toBe('disliked');
    vi.advanceTimersByTime(300);
    expect(onCommitReaction).not.toHaveBeenCalled();

    useTestHook('disliked').handleClick({ detail: 1 } as never);
    expect(useTestHook('disliked').displayedReaction).toBe('neutral');
    vi.advanceTimersByTime(220);
    expect(onCommitReaction).toHaveBeenCalledTimes(1);
    expect(onCommitReaction).toHaveBeenCalledWith('neutral');
  });

  it('opens a persistent context menu on right-click hiding the active reaction', () => {
    const onCommitReaction = vi.fn();

    const useTestHook = (reaction: SongReaction) => {
      beginRender();
      return useSongReactionButton({
        songId: 4,
        reaction,
        onCommitReaction
      });
    };

    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();

    // Neutral hides Neutral
    useTestHook('neutral').handleContextMenu({
      preventDefault,
      stopPropagation,
      pageX: 120,
      pageY: 240
    } as never);
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(stopPropagation).toHaveBeenCalledTimes(1);
    expect(mockUpdateContextMenuData).toHaveBeenLastCalledWith(
      true,
      expect.any(Array),
      120,
      240,
      undefined,
      { isHoverTriggered: false }
    );
    const neutralItems = mockUpdateContextMenuData.mock.calls.at(-1)?.[1] as ContextMenuItem[];
    expect(neutralItems.filter((i) => !i.isDisabled).map((i) => i.label)).toEqual([
      'song.reactionLike',
      'song.reactionDislike'
    ]);

    // Liked hides Like, and selecting Dislike commits immediately
    useTestHook('liked').handleContextMenu({
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
      pageX: 50,
      pageY: 60
    } as never);
    const likedItems = mockUpdateContextMenuData.mock.calls.at(-1)?.[1] as ContextMenuItem[];
    expect(likedItems.filter((i) => !i.isDisabled).map((i) => i.label)).toEqual([
      'song.reactionDislike',
      'song.reactionNeutral'
    ]);
    likedItems.find((i) => i.label === 'song.reactionDislike')?.handlerFunction?.();
    expect(useTestHook('liked').displayedReaction).toBe('disliked');
    expect(onCommitReaction).toHaveBeenCalledWith('disliked');

    // Disliked hides Dislike
    resetHookSlots();
    useTestHook('disliked').handleContextMenu({
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
      pageX: 50,
      pageY: 60
    } as never);
    const dislikedItems = mockUpdateContextMenuData.mock.calls.at(-1)?.[1] as ContextMenuItem[];
    expect(dislikedItems.filter((i) => !i.isDisabled).map((i) => i.label)).toEqual([
      'song.reactionLike',
      'song.reactionNeutral'
    ]);
  });

  it('opens a hover-triggered menu after 400ms and auto-closes on mouse leave', () => {
    const onCommitReaction = vi.fn();

    beginRender();
    const hook = useSongReactionButton({
      songId: 5,
      reaction: 'neutral',
      onCommitReaction
    });

    hook.handleMouseEnter({
      currentTarget: {
        getBoundingClientRect: () => ({ left: 100, top: 750, bottom: 780 })
      }
    } as never);

    expect(mockUpdateContextMenuData).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);

    // Near bottom of 800px window -> anchors at top (750) so ContextMenu flips upward
    expect(mockUpdateContextMenuData).toHaveBeenCalledWith(
      true,
      expect.any(Array),
      100,
      750,
      undefined,
      { isHoverTriggered: true }
    );

    // Simulate ContextMenu now open as hover-triggered
    mockStoreState.contextMenuData.isVisible = true;
    mockStoreState.contextMenuData.isHoverTriggered = true;

    hook.handleMouseLeave();
    vi.advanceTimersByTime(180);
    expect(mockUpdateContextMenuData).toHaveBeenLastCalledWith(false);
  });

  it('ignores clicks, hover, and right-click when disabled', () => {
    const onCommitReaction = vi.fn();

    beginRender();
    const hook = useSongReactionButton({
      songId: 3,
      reaction: 'neutral',
      disabled: true,
      onCommitReaction
    });

    hook.handleClick();
    hook.handleDoubleClick();
    hook.handleContextMenu({ preventDefault: vi.fn(), stopPropagation: vi.fn() } as never);
    hook.handleMouseEnter({
      currentTarget: { getBoundingClientRect: () => ({ left: 0, top: 0, bottom: 20 }) }
    } as never);
    vi.advanceTimersByTime(500);

    beginRender();
    expect(
      useSongReactionButton({
        songId: 3,
        reaction: 'neutral',
        disabled: true,
        onCommitReaction
      }).displayedReaction
    ).toBe('neutral');
    expect(onCommitReaction).not.toHaveBeenCalled();
    expect(mockUpdateContextMenuData).not.toHaveBeenCalled();
  });
});
