import fsSync from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

import { app } from 'electron';

export const getAppRootPath = (): string =>
  typeof app?.getAppPath === 'function' ? app.getAppPath() : process.cwd();

export const resolveOutPath = (...segments: string[]): string =>
  path.join(getAppRootPath(), 'out', ...segments);

export const resolvePreloadPath = (): string => resolveOutPath('preload', 'index.mjs');

export const resolveRendererHtmlPath = (): string => resolveOutPath('renderer', 'index.html');

export const resolveSongParseWorkerUrl = (fallbackDir?: string): URL => {
  const appOutWorkerPath = resolveOutPath('main', 'songParseWorker.js');
  if (fsSync.existsSync(appOutWorkerPath)) {
    return pathToFileURL(appOutWorkerPath);
  }

  const cwdOutWorkerPath = path.resolve(process.cwd(), 'out', 'main', 'songParseWorker.js');
  if (fsSync.existsSync(cwdOutWorkerPath)) {
    return pathToFileURL(cwdOutWorkerPath);
  }

  const sourceDir =
    fallbackDir ?? (typeof import.meta.dirname === 'string' ? import.meta.dirname : __dirname);
  return pathToFileURL(path.resolve(sourceDir, 'songParseWorker.ts'));
};
