import path from 'path';

import { describe, expect, test } from 'vitest';

import {
  buildFolderTree,
  isPathInside,
  isSamePath,
  isSupportedMusicFile,
  normalizeFolderPath,
  toPathKey
} from '../../../../src/main/fs/folderPathUtils';

describe('folderPathUtils', () => {
  test('isSupportedMusicFile matches audio extensions case-insensitively', () => {
    expect(isSupportedMusicFile('track.mp3')).toBe(true);
    expect(isSupportedMusicFile('TRACK.MP3')).toBe(true);
    expect(isSupportedMusicFile('Album/01 - Song.FlAc')).toBe(true);
    expect(isSupportedMusicFile('song.M4A')).toBe(true);
    expect(isSupportedMusicFile('cover.jpg')).toBe(false);
    expect(isSupportedMusicFile('notes.txt')).toBe(false);
    expect(isSupportedMusicFile('noext')).toBe(false);
  });

  test('normalizeFolderPath strips trailing separator but preserves root', () => {
    const sample = path.join('music', 'artist', 'album') + path.sep;
    expect(normalizeFolderPath(sample)).toBe(path.join('music', 'artist', 'album'));

    const fsRoot = path.parse(process.cwd()).root;
    expect(normalizeFolderPath(fsRoot)).toBe(fsRoot);
  });

  test('isPathInside enforces segment boundaries and rejects prefix siblings', () => {
    const root = path.resolve('/library/Music');
    const nested = path.resolve('/library/Music/R.E.M./Automatic');
    const sibling = path.resolve('/library/Music2/Song');

    expect(isPathInside(nested, root)).toBe(true);
    expect(isPathInside(root, root)).toBe(false);
    expect(isPathInside(sibling, root)).toBe(false);
  });

  test('isSamePath and toPathKey respect platform case rules', () => {
    const a = path.resolve('/library/Music/Rock');
    const b = path.resolve('/library/Music/Rock') + path.sep;
    expect(isSamePath(a, b)).toBe(true);
    expect(toPathKey(a)).toBe(toPathKey(b));
  });

  test('buildFolderTree reconstructs nested subFolders from flat rows', () => {
    const rootPath = path.resolve('/library/Music');
    const artistPath = path.join(rootPath, 'R.E.M.');
    const albumPath = path.join(artistPath, 'Out of Time');
    const otherRoot = path.resolve('/library/Podcasts');

    const tree = buildFolderTree(
      [
        { path: albumPath, isRoot: false, id: 3 },
        { path: rootPath, isRoot: true, id: 1 },
        { path: artistPath, isRoot: false, id: 2 },
        { path: otherRoot, isRoot: true, id: 4 }
      ],
      (row) => ({
        path: row.path,
        id: row.id,
        subFolders: [] as Array<{ path: string; id: number; subFolders: unknown[] }>
      })
    );

    expect(tree).toHaveLength(2);
    expect(tree[0].path).toBe(rootPath);
    expect(tree[0].subFolders).toHaveLength(1);
    expect(tree[0].subFolders[0].path).toBe(artistPath);
    expect(tree[0].subFolders[0].subFolders).toHaveLength(1);
    expect(tree[0].subFolders[0].subFolders[0].path).toBe(albumPath);
    expect(tree[1].path).toBe(otherRoot);
    expect(tree[1].subFolders).toHaveLength(0);
  });
});
