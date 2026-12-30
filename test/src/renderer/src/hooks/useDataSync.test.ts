import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockInvalidateQueries, mockPlayerOn, mockPlayerOff, mockRegisterDataUpdate } = vi.hoisted(
  () => ({
    mockInvalidateQueries: vi.fn(),
    mockPlayerOn: vi.fn(),
    mockPlayerOff: vi.fn(),
    mockRegisterDataUpdate: vi.fn()
  })
);

vi.mock('react', () => ({
  useEffect: (fn: () => void) => {
    fn();
  }
}));

vi.mock('@renderer/index', () => ({
  queryClient: {
    invalidateQueries: mockInvalidateQueries
  }
}));

vi.mock('@renderer/hooks/useAudioPlayer', () => ({
  getPlayer: () => ({
    on: mockPlayerOn,
    off: mockPlayerOff
  })
}));

import { useDataSync } from '@renderer/hooks/useDataSync';
import { homeQuery } from '@renderer/queries/home';
import { searchQuery } from '@renderer/queries/search';
import { songQuery } from '@renderer/queries/songs';

describe('useDataSync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (globalThis as unknown as { window: unknown }).window = {
      api: {
        dataUpdates: {
          dataUpdateEvent: mockRegisterDataUpdate,
          removeDataUpdateEventListeners: vi.fn()
        }
      }
    };
  });

  it('invalidates song, search, and home queries on blacklist/songBlacklist events', () => {
    useDataSync();

    const listener = mockRegisterDataUpdate.mock.calls[0]?.[0] as
      | ((_: unknown, events: DataUpdateEvent[]) => void)
      | undefined;
    expect(listener).toBeDefined();

    listener?.(null, [{ dataType: 'blacklist/songBlacklist' }]);

    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: songQuery._def });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: searchQuery.query._def });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: homeQuery._def });
  });

  it('invalidates song, search, and home queries on blacklist/folderBlacklist events', () => {
    useDataSync();

    const listener = mockRegisterDataUpdate.mock.calls[0]?.[0] as
      | ((_: unknown, events: DataUpdateEvent[]) => void)
      | undefined;
    expect(listener).toBeDefined();

    listener?.(null, [{ dataType: 'blacklist/folderBlacklist' }]);

    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: songQuery._def });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: searchQuery.query._def });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: homeQuery._def });
  });
});
