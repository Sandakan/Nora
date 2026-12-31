import 'dotenv/config';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import sharp from 'sharp';
import { vi } from 'vitest';

import { initBenchmarkState } from './benchmarkState';

// Match src/main/main.ts Sharp memory and concurrency configuration.
sharp.cache({ memory: 25, files: 0, items: 50 });
sharp.concurrency(1);

// Create the isolated per-run userData directory before any @main modules (logger, db, filesystem) load.
const tempUserDataDir = fsSync.mkdtempSync(path.join(os.tmpdir(), 'nora-bench-'));
fsSync.mkdirSync(path.join(tempUserDataDir, 'logs'), { recursive: true });
const state = initBenchmarkState(tempUserDataDir);

// Ensure audioEngine.ts resolveNativeBinaryPath() never sees undefined process.resourcesPath under Node.
if (!process.resourcesPath) {
  Object.defineProperty(process, 'resourcesPath', {
    value: process.cwd(),
    configurable: true,
    writable: true
  });
}

vi.mock('electron', () => ({
  app: {
    getPath: vi.fn((name: string) => {
      if (name === 'userData') return state.tempUserDataDir;
      return path.join(state.tempUserDataDir, name);
    }),
    getAppPath: vi.fn(() => process.cwd()),
    isPackaged: false,
    on: vi.fn(),
    whenReady: vi.fn(() => Promise.resolve()),
    setAppUserModelId: vi.fn(),
    isDefaultProtocolClient: vi.fn(() => true),
    setAsDefaultProtocolClient: vi.fn(() => true),
    commandLine: {
      appendSwitch: vi.fn()
    }
  },
  BrowserWindow: Object.assign(vi.fn(), {
    getAllWindows: vi.fn(() => [])
  }),
  ipcMain: {
    handle: vi.fn(),
    on: vi.fn()
  },
  dialog: {
    showOpenDialog: vi.fn(),
    showSaveDialog: vi.fn()
  },
  shell: {
    openPath: vi.fn(),
    showItemInFolder: vi.fn()
  },
  net: {
    fetch: vi.fn((...args: Parameters<typeof fetch>) => globalThis.fetch(...args))
  }
}));

vi.mock('../../src/main/main', () => ({
  dataUpdateEvent: vi.fn(),
  sendMessageToRenderer: vi.fn((props: MessageToRendererProps) => {
    state.onRendererMessage?.(props);
  })
}));

vi.mock('../../src/main/other/generatePalette', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/main/other/generatePalette')>();
  return {
    ...actual,
    generatePalettes: async () => {
      if (state.suppressAutoGeneratePalettes) {
        return;
      }
      return actual.generatePalettes();
    }
  };
});

vi.mock('../../src/main/parseSong/parseSong', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/main/parseSong/parseSong')>();
  return {
    ...actual,
    tryToParseSong: async (...args: Parameters<typeof actual.tryToParseSong>) => {
      const start = performance.now();
      try {
        return await actual.tryToParseSong(...args);
      } finally {
        state.onSongParsed?.(args[0], performance.now() - start);
      }
    }
  };
});

vi.mock('../../src/main/parseSong/ingestSongsPipeline', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../src/main/parseSong/ingestSongsPipeline')>();
  return {
    ...actual,
    ingestSongsWithWorkers: async (
      inputs: Parameters<typeof actual.ingestSongsWithWorkers>[0],
      options?: Parameters<typeof actual.ingestSongsWithWorkers>[1]
    ) => {
      return actual.ingestSongsWithWorkers(inputs, {
        ...options,
        onSongTiming: (songPath, durationMs) => {
          options?.onSongTiming?.(songPath, durationMs);
          state.onSongParsed?.(songPath, durationMs);
        }
      });
    }
  };
});

vi.mock('../../src/main/fs/folderWatcherManager', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/main/fs/folderWatcherManager')>();
  return {
    ...actual,
    startWatchingRoot: vi.fn()
  };
});

vi.mock('../../src/main/recommendations/featureIndexer', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../src/main/recommendations/featureIndexer')>();
  return {
    ...actual,
    indexSongAudioFeatures: async (songId: number, filePath: string, trx?: DB | DBTransaction) => {
      if (state.suppressBackgroundFeatureIndexing) {
        return null;
      }
      return actual.indexSongAudioFeatures(songId, filePath, trx);
    }
  };
});
