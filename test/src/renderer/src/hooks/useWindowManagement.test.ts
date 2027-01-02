import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockRemoveEnterFullscreen,
  mockRemoveLeaveFullscreen,
  mockOnEnterFullscreen,
  mockOnLeaveFullscreen,
  mockOnWindowBlur,
  mockOnWindowFocus,
  effectCleanups
} = vi.hoisted(() => ({
  mockRemoveEnterFullscreen: vi.fn(),
  mockRemoveLeaveFullscreen: vi.fn(),
  mockOnEnterFullscreen: vi.fn(),
  mockOnLeaveFullscreen: vi.fn(),
  mockOnWindowBlur: vi.fn(),
  mockOnWindowFocus: vi.fn(),
  effectCleanups: [] as Array<() => void>
}));

vi.mock('react', () => ({
  useCallback: (fn: unknown) => fn,
  useEffect: (fn: () => void | (() => void)) => {
    const cleanup = fn();
    if (typeof cleanup === 'function') {
      effectCleanups.push(cleanup);
    }
  }
}));

vi.mock('@renderer/components/LazyPrompts', () => ({
  UnsupportedFileMessagePrompt: () => null
}));

vi.mock('@renderer/store/store', () => ({
  store: {
    state: {
      currentSongData: { title: '', artists: [] }
    }
  }
}));

import { useWindowManagement } from '@renderer/hooks/useWindowManagement';

describe('useWindowManagement', () => {
  beforeEach(() => {
    effectCleanups.length = 0;
    vi.clearAllMocks();

    mockOnEnterFullscreen.mockReturnValue(mockRemoveEnterFullscreen);
    mockOnLeaveFullscreen.mockReturnValue(mockRemoveLeaveFullscreen);
    mockOnWindowBlur.mockReturnValue(vi.fn());
    mockOnWindowFocus.mockReturnValue(vi.fn());

    const win = window as unknown as {
      api: Record<string, unknown>;
    };
    win.api = {
      ...win.api,
      windowControls: {
        onWindowBlur: mockOnWindowBlur,
        onWindowFocus: mockOnWindowFocus
      },
      fullscreen: {
        onEnterFullscreen: mockOnEnterFullscreen,
        onLeaveFullscreen: mockOnLeaveFullscreen
      }
    };
  });

  it('toggles fullscreen class on enter/leave events and cleans up listeners on unmount', () => {
    const classList = {
      add: vi.fn(),
      remove: vi.fn()
    };
    const appRef = {
      current: { classList } as unknown as HTMLDivElement
    };

    useWindowManagement(appRef);

    expect(mockOnEnterFullscreen).toHaveBeenCalledTimes(1);
    expect(mockOnLeaveFullscreen).toHaveBeenCalledTimes(1);

    const enterHandler = mockOnEnterFullscreen.mock.calls[0][0] as () => void;
    const leaveHandler = mockOnLeaveFullscreen.mock.calls[0][0] as () => void;

    enterHandler();
    expect(classList.add).toHaveBeenCalledWith('fullscreen');

    leaveHandler();
    expect(classList.remove).toHaveBeenCalledWith('fullscreen');

    effectCleanups.forEach((cleanup) => cleanup());

    expect(mockRemoveEnterFullscreen).toHaveBeenCalledTimes(1);
    expect(mockRemoveLeaveFullscreen).toHaveBeenCalledTimes(1);
  });
});
