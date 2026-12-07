import { createMutationKeys, createQueryKeys } from '@lukemorales/query-key-factory';

export const settingsQuery = createQueryKeys('settings', {
  all: {
    queryKey: null,
    queryFn: async () => window.api.settings.getUserSettings()
  },
  storageMetrics: {
    queryKey: null,
    queryFn: async () => window.api.storageData.getStorageUsage()
  },
  listenBrainzSessionStatus: {
    queryKey: null,
    queryFn: async () => window.api.listenBrainz.getSessionStatus()
  },
  unparsableSongs: {
    queryKey: null,
    queryFn: async () => window.api.audioLibraryControls.getUnparsableSongs()
  }
});

export const settingsMutation = createMutationKeys('settings', {
  changeAppTheme: null,
  toggleMiniPlayerAlwaysOnTop: null
});
