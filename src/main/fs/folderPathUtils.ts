import path from 'path';

import { appPreferences } from '../../../package.json';

const SUPPORTED_MUSIC_EXTENSIONS = new Set(
  appPreferences.supportedMusicExtensions.map((ext) => `.${ext.toLowerCase()}`)
);

const IS_CASE_INSENSITIVE_FS = process.platform === 'win32' || process.platform === 'darwin';

/**
 * Normalizes a file or folder path and strips any redundant trailing separator while preserving
 * filesystem roots (e.g. `C:\` or `/`).
 */
export const normalizeFolderPath = (targetPath: string): string => {
  const normalized = path.normalize(targetPath);
  const { root } = path.parse(normalized);
  if (normalized.length > root.length && normalized.endsWith(path.sep)) {
    return normalized.slice(0, -1);
  }
  return normalized;
};

/** Returns a canonical lookup key for a path, accounting for platform filesystem case-sensitivity. */
export const toPathKey = (targetPath: string): string => {
  const normalized = normalizeFolderPath(targetPath);
  return IS_CASE_INSENSITIVE_FS ? normalized.toLowerCase() : normalized;
};

/** Checks whether two paths refer to the same location on the current OS. */
export const isSamePath = (a: string, b: string): boolean => {
  return toPathKey(a) === toPathKey(b);
};

/**
 * Checks whether `childPath` is strictly inside `parentPath` using path-segment boundaries rather
 * than naive string prefix matching.
 */
export const isPathInside = (childPath: string, parentPath: string): boolean => {
  const rel = path.relative(toPathKey(parentPath), toPathKey(childPath));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
};

/** Checks whether a file path has a supported audio extension (case-insensitive). */
export const isSupportedMusicFile = (filePath: string): boolean => {
  return SUPPORTED_MUSIC_EXTENSIONS.has(path.extname(filePath).toLowerCase());
};

/**
 * Reconstructs a nested folder tree in memory from flat folder records using `path.dirname()`
 * ancestor lookups in O(N * depth) time.
 */
export const buildFolderTree = <
  T extends { path: string; isRoot: boolean },
  R extends { path: string; subFolders: R[] }
>(
  flatFolders: T[],
  mapNode: (folder: T) => R
): R[] => {
  const nodeMap = new Map<string, R>();
  const orderedNodes: Array<{ folder: T; node: R }> = [];

  for (const folder of flatFolders) {
    const node = mapNode(folder);
    nodeMap.set(toPathKey(folder.path), node);
    orderedNodes.push({ folder, node });
  }

  const roots: R[] = [];

  for (const { folder, node } of orderedNodes) {
    if (folder.isRoot) {
      roots.push(node);
      continue;
    }

    let attached = false;
    let current = normalizeFolderPath(folder.path);
    let parent = normalizeFolderPath(path.dirname(current));

    while (parent !== current) {
      const parentNode = nodeMap.get(toPathKey(parent));
      if (parentNode) {
        parentNode.subFolders.push(node);
        attached = true;
        break;
      }
      current = parent;
      parent = normalizeFolderPath(path.dirname(current));
    }

    if (!attached) {
      roots.push(node);
    }
  }

  return roots;
};
