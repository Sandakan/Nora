import fs from 'fs';
import path from 'path';

import { describe, expect, it } from 'vitest';

const routeTreePath = path.resolve(__dirname, '../../../../src/renderer/src/routeTree.gen.ts');

describe('routeTree.gen', () => {
  const source = fs.readFileSync(routeTreePath, 'utf-8');

  it('registers the song edit route directly under /main-player rather than /songs/$songId', () => {
    const editRouteBlock = source.match(
      /const MainPlayerSongsSongIdEditRoute\s*=\s*MainPlayerSongsSongIdEditRouteImport\.update\(\{[\s\S]*?\}\s*as\s*any\)/
    );

    expect(editRouteBlock).not.toBeNull();
    expect(editRouteBlock![0]).toContain("id: '/songs/$songId_/edit'");
    expect(editRouteBlock![0]).toContain("path: '/songs/$songId/edit'");
    expect(editRouteBlock![0]).toContain('getParentRoute: () => MainPlayerRouteRoute');
    expect(editRouteBlock![0]).not.toContain('MainPlayerSongsSongIdRoute');
  });

  it('declares /main-player/songs/$songId/edit as the fullPath with MainPlayerRouteRoute as parentRoute', () => {
    const fileRouteEntry = source.match(/'\/main-player\/songs\/\$songId_\/edit':\s*\{[\s\S]*?\}/);

    expect(fileRouteEntry).not.toBeNull();
    expect(fileRouteEntry![0]).toContain("fullPath: '/main-player/songs/$songId/edit'");
    expect(fileRouteEntry![0]).toContain('parentRoute: typeof MainPlayerRouteRoute');
  });

  it('keeps SongInfoPage route ($songId) as a leaf route with no nested children', () => {
    expect(source).not.toContain('MainPlayerSongsSongIdRouteChildren');
    expect(source).not.toContain('MainPlayerSongsSongIdRoute._addFileChildren');
  });

  it('only attaches file children to layout routes', () => {
    const matches = [...source.matchAll(/(\w+)\._addFileChildren\(/g)].map((m) => m[1]);
    const allowedParents = new Set(['rootRouteImport', 'MainPlayerRouteRoute']);

    for (const parent of matches) {
      expect(allowedParents.has(parent)).toBe(true);
    }
  });
});
