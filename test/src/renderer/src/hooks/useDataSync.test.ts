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
import { albumQuery } from '@renderer/queries/albums';
import { artistQuery } from '@renderer/queries/aritsts';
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

  it.each<DataUpdateEventTypes>(['blacklist/songBlacklist', 'blacklist/folderBlacklist'])(
    'invalidates song, search, and home queries on %s events',
    (dataType) => {
      useDataSync();

      const listener = mockRegisterDataUpdate.mock.calls[0]?.[0] as
        | ((_: unknown, events: DataUpdateEvent[]) => void)
        | undefined;
      expect(listener).toBeDefined();

      listener?.(null, [{ dataType }]);

      expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: songQuery._def });
      expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: searchQuery.query._def });
      expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: homeQuery._def });
    }
  );

  it('invalidates artist list/single, song, album, search, and home queries on artists/artworks without invalidating fetchOnlineInfo', () => {
    useDataSync();

    const listener = mockRegisterDataUpdate.mock.calls[0]?.[0] as
      | ((_: unknown, events: DataUpdateEvent[]) => void)
      | undefined;
    expect(listener).toBeDefined();

    listener?.(null, [{ dataType: 'artists/artworks' }]);

    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: artistQuery.all._def });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: artistQuery.single._def });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: songQuery._def });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: albumQuery._def });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: searchQuery.query._def });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({ queryKey: homeQuery._def });
    expect(mockInvalidateQueries).not.toHaveBeenCalledWith({
      queryKey: artistQuery.fetchOnlineInfo._def
    });
    expect(mockInvalidateQueries).not.toHaveBeenCalledWith({ queryKey: artistQuery._def });
  });
});
