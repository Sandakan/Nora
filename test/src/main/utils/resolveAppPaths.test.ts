import fsSync from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';

import { afterEach, describe, expect, it, vi } from 'vitest';

const mockApp = vi.hoisted(() => ({
  getAppPath: vi.fn(() => path.join(os.tmpdir(), 'nora-app-root'))
}));

vi.mock('electron', () => ({
  app: mockApp
}));

import {
  getAppRootPath,
  resolveOutPath,
  resolvePreloadPath,
  resolveRendererHtmlPath,
  resolveSongParseWorkerUrl
} from '@main/utils/resolveAppPaths';

describe('resolveAppPaths', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resolves preload and renderer paths for packaged app.asar layout', () => {
    const asarRoot = path.join('C:', 'Apps', 'Nora', 'resources', 'app.asar');
    mockApp.getAppPath.mockReturnValue(asarRoot);

    expect(getAppRootPath()).toBe(asarRoot);
    expect(resolveOutPath('main', 'main.js')).toBe(path.join(asarRoot, 'out', 'main', 'main.js'));
    expect(resolvePreloadPath()).toBe(path.join(asarRoot, 'out', 'preload', 'index.mjs'));
    expect(resolveRendererHtmlPath()).toBe(path.join(asarRoot, 'out', 'renderer', 'index.html'));
  });

  it('resolves preload and renderer paths for dev repository root', () => {
    const devRoot = path.join('C:', 'Projects', 'Nora');
    mockApp.getAppPath.mockReturnValue(devRoot);

    expect(resolvePreloadPath()).toBe(path.join(devRoot, 'out', 'preload', 'index.mjs'));
    expect(resolveRendererHtmlPath()).toBe(path.join(devRoot, 'out', 'renderer', 'index.html'));
  });

  it('prefers app out/main/songParseWorker.js when it exists', () => {
    const appRoot = path.join('C:', 'Apps', 'Nora', 'resources', 'app.asar');
    const expectedWorker = path.join(appRoot, 'out', 'main', 'songParseWorker.js');
    mockApp.getAppPath.mockReturnValue(appRoot);

    vi.spyOn(fsSync, 'existsSync').mockImplementation((p) => p === expectedWorker);

    expect(resolveSongParseWorkerUrl('/some/chunk/dir').href).toBe(
      pathToFileURL(expectedWorker).href
    );
  });

  it('falls back to source songParseWorker.ts when no built worker exists', () => {
    const fallbackDir = path.join(os.tmpdir(), 'nora-workers');
    vi.spyOn(fsSync, 'existsSync').mockReturnValue(false);

    expect(resolveSongParseWorkerUrl(fallbackDir).href).toBe(
      pathToFileURL(path.resolve(fallbackDir, 'songParseWorker.ts')).href
    );
  });
});
