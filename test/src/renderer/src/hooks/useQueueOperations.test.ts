import { beforeEach, describe, expect, test, vi } from 'vitest';

const playbackMock = {
  insertNext: vi.fn(),
  addToQueue: vi.fn(),
  removeFromQueue: vi.fn(),
  createQueue: vi.fn(),
  clearQueue: vi.fn(),
  jumpToQueueIndex: vi.fn(),
  toggleShuffle: vi.fn(),
  getState: vi.fn().mockResolvedValue({}),
  getQueue: vi.fn().mockResolvedValue({}),
  onStateChanged: vi.fn(() => () => {}),
  onQueueChanged: vi.fn(() => () => {}),
  onPositionTick: vi.fn(() => () => {}),
  onError: vi.fn(() => () => {})
};

vi.stubGlobal('window', {
  api: {
    playback: playbackMock
  }
});

vi.mock('react', () => ({
  useCallback: (fn: unknown) => fn
}));

import { useQueueOperations } from '../../../../../src/renderer/src/hooks/useQueueOperations';
import { getPlaybackClient } from '../../../../../src/renderer/src/other/playbackClient';

describe('useQueueOperations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const queue = getPlaybackClient().queue;
    queue.songIds = [10, 20, 30, 40];
    queue.position = 1; // current is 20
  });

  test('addToNext forwards insertNext and removes non-current duplicates via IPC', () => {
    const { addToNext } = useQueueOperations();
    addToNext([40, 20], { removeDuplicates: true });

    expect(playbackMock.removeFromQueue).toHaveBeenCalledTimes(1);
    expect(playbackMock.removeFromQueue).toHaveBeenCalledWith(3);
    expect(playbackMock.insertNext).toHaveBeenCalledWith([40, 20]);
  });

  test('addToEnd forwards addToQueue and protects current song on duplicate removal', () => {
    const { addToEnd } = useQueueOperations();
    addToEnd([10, 20], { removeDuplicates: true });

    expect(playbackMock.removeFromQueue).toHaveBeenCalledTimes(1);
    expect(playbackMock.removeFromQueue).toHaveBeenCalledWith(0);
    expect(playbackMock.addToQueue).toHaveBeenCalledWith([10, 20]);
  });
});
