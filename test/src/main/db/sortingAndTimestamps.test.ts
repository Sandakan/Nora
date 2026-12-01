import path from 'path';

import { PGlite } from '@electric-sql/pglite';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { cube } from '@electric-sql/pglite/contrib/cube';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@db/db', () => ({
  db: {}
}));

vi.mock('@main/logger', () => ({
  default: {
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    verbose: vi.fn()
  }
}));

import {
  albums,
  albumsSongs,
  artists,
  artistsSongs,
  genres,
  genresSongs,
  playEvents,
  playHistory,
  playlists,
  playlistsSongs,
  relations,
  songs
} from '@db/schema';
import { getAllAlbums } from '@main/db/queries/albums';
import { getAllArtists } from '@main/db/queries/artists';
import { getAllGenres } from '@main/db/queries/genres';
import { getAllSongsInHistory } from '@main/db/queries/history';
import { getAllPlaylists } from '@main/db/queries/playlists';
import { getAllSongs, getAllSongsInFavorite } from '@main/db/queries/songs';
import { convertToSongData } from '@main/utils/convert';

describe('DB Sorting, Filtering & Timestamps', () => {
  let pg: PGlite;
  let testDb: ReturnType<typeof drizzle<typeof relations>>;
  let savedWindow: unknown;

  beforeAll(async () => {
    // test/setup.ts defines a mock globalThis.window without location, which tricks PGlite into browser mode
    const globalScope = globalThis as unknown as Record<string, unknown>;
    savedWindow = globalScope.window;
    delete globalScope.window;

    pg = await PGlite.create('memory://', {
      extensions: { citext, cube, pg_trgm }
    });
    await pg.exec('CREATE EXTENSION IF NOT EXISTS citext;');
    await pg.exec('CREATE EXTENSION IF NOT EXISTS cube;');
    await pg.exec('CREATE EXTENSION IF NOT EXISTS pg_trgm;');
    testDb = drizzle({ client: pg, relations }) as unknown as ReturnType<
      typeof drizzle<typeof relations>
    >;
    await migrate(testDb as unknown as Parameters<typeof migrate>[0], {
      migrationsFolder: path.resolve(process.cwd(), 'resources/drizzle')
    });
  });

  afterAll(async () => {
    await pg?.close();
    if (savedWindow !== undefined) {
      (globalThis as unknown as Record<string, unknown>).window = savedWindow;
    }
  });

  beforeEach(async () => {
    await pg.exec(`
      TRUNCATE TABLE
        play_events,
        play_history,
        playlists_songs,
        genres_songs,
        albums_songs,
        artists_songs,
        playlists,
        genres,
        albums,
        artists,
        songs
      RESTART IDENTITY CASCADE;
    `);
  });

  it('sorts dateAddedDescending/Ascending by fileCreatedAt rather than DB createdAt', async () => {
    // Rival was created on disk Nov 27, inserted into DB first (older createdAt)
    // Zerb was created on disk Jul 8, inserted into DB second (newer createdAt)
    await testDb.insert(songs).values([
      {
        title: 'Rival - Within Me',
        duration: 200,
        path: 'D:/Music/Rival - Within Me.mp3',
        fileCreatedAt: new Date('2026-11-27T23:25:49Z'),
        fileModifiedAt: new Date('2026-11-27T23:25:57Z'),
        createdAt: new Date('2026-12-01T10:00:00Z'),
        updatedAt: new Date('2026-12-01T10:00:00Z')
      },
      {
        title: 'Zerb - Mwaki',
        duration: 180,
        path: 'D:/Music/Zerb - Mwaki.mp3',
        fileCreatedAt: new Date('2026-07-08T22:53:47Z'),
        fileModifiedAt: new Date('2026-11-05T16:07:04Z'),
        createdAt: new Date('2026-12-01T10:00:05Z'),
        updatedAt: new Date('2026-12-01T10:00:05Z')
      }
    ]);

    const newest = await getAllSongs({ sortType: 'dateAddedDescending' }, testDb as unknown as DB);
    expect(newest.data.map((s) => s.title)).toEqual(['Rival - Within Me', 'Zerb - Mwaki']);

    const oldest = await getAllSongs({ sortType: 'dateAddedAscending' }, testDb as unknown as DB);
    expect(oldest.data.map((s) => s.title)).toEqual(['Zerb - Mwaki', 'Rival - Within Me']);

    // addedOrder still reflects DB insertion order (createdAt DESC)
    const addedOrder = await getAllSongs({ sortType: 'addedOrder' }, testDb as unknown as DB);
    expect(addedOrder.data.map((s) => s.title)).toEqual(['Zerb - Mwaki', 'Rival - Within Me']);
  });

  it('maps addedDate, createdDate, and modifiedDate accurately in convertToSongData', async () => {
    const fileCreatedAt = new Date('2026-07-08T22:53:47Z');
    const fileModifiedAt = new Date('2026-11-05T16:07:04Z');
    const createdAt = new Date('2026-12-01T10:00:00Z');
    const updatedAt = new Date('2026-12-01T11:00:00Z');

    await testDb.insert(songs).values({
      title: 'Timestamp Song',
      duration: 210,
      path: 'D:/Music/Timestamp Song.mp3',
      fileCreatedAt,
      fileModifiedAt,
      createdAt,
      updatedAt
    });

    const res = await getAllSongs({ sortType: 'aToZ' }, testDb as unknown as DB);
    const converted = convertToSongData(res.data[0]);

    expect(converted.addedDate).toBe(createdAt.getTime());
    expect(converted.createdDate).toBe(fileCreatedAt.getTime());
    expect(converted.modifiedDate).toBe(fileModifiedAt.getTime());
  });

  it('handles all SongSortTypes including case-insensitive, listen counts, artist/album names, and NULLS LAST', async () => {
    const [alphaSong, betaSong, zedSong] = await testDb
      .insert(songs)
      .values([
        {
          title: 'alpha',
          duration: 120,
          path: 'D:/Music/alpha.mp3',
          year: 2020,
          trackNumber: 2,
          skipCount: 5,
          isFavorite: true,
          isFavoriteUpdatedAt: new Date('2026-11-01T00:00:00Z'),
          fileCreatedAt: new Date('2026-01-01T00:00:00Z'),
          fileModifiedAt: new Date('2026-01-01T00:00:00Z')
        },
        {
          title: 'Beta',
          duration: 130,
          path: 'D:/Music/beta.mp3',
          year: null,
          trackNumber: null,
          skipCount: 1,
          isFavorite: true,
          isFavoriteUpdatedAt: new Date('2026-11-02T00:00:00Z'),
          fileCreatedAt: new Date('2026-02-01T00:00:00Z'),
          fileModifiedAt: new Date('2026-02-01T00:00:00Z')
        },
        {
          title: 'zed',
          duration: 140,
          path: 'D:/Music/zed.mp3',
          year: 2024,
          trackNumber: 1,
          skipCount: 0,
          isFavorite: false,
          fileCreatedAt: new Date('2026-03-01T00:00:00Z'),
          fileModifiedAt: new Date('2026-03-01T00:00:00Z')
        }
      ])
      .returning();

    const [artistZ, artistA] = await testDb
      .insert(artists)
      .values([{ name: 'Zeta Artist' }, { name: 'Alpha Artist' }])
      .returning();

    const [albumB, albumA] = await testDb
      .insert(albums)
      .values([{ title: 'B Album' }, { title: 'A Album' }])
      .returning();

    await testDb.insert(artistsSongs).values([
      { songId: alphaSong.id, artistId: artistZ.id },
      { songId: zedSong.id, artistId: artistA.id }
    ]);
    await testDb.insert(albumsSongs).values([
      { songId: alphaSong.id, albumId: albumB.id },
      { songId: zedSong.id, albumId: albumA.id }
    ]);

    // Play events: alphaSong has 2 recent plays; betaSong has 3 old plays (>30 days ago); zedSong has 0 plays
    const oldDate = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000);
    const recentDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    await testDb.insert(playEvents).values([
      { songId: alphaSong.id, playbackPercentage: '100', createdAt: recentDate },
      { songId: alphaSong.id, playbackPercentage: '100', createdAt: recentDate },
      { songId: betaSong.id, playbackPercentage: '100', createdAt: oldDate },
      { songId: betaSong.id, playbackPercentage: '100', createdAt: oldDate },
      { songId: betaSong.id, playbackPercentage: '100', createdAt: oldDate }
    ]);

    const aToZ = await getAllSongs({ sortType: 'aToZ' }, testDb as unknown as DB);
    expect(aToZ.data.map((s) => s.title)).toEqual(['alpha', 'Beta', 'zed']);

    const yearDesc = await getAllSongs(
      { sortType: 'releasedYearDescending' },
      testDb as unknown as DB
    );
    expect(yearDesc.data.map((s) => s.title)).toEqual(['zed', 'alpha', 'Beta']);

    const allTime = await getAllSongs({ sortType: 'allTimeMostListened' }, testDb as unknown as DB);
    expect(allTime.data.map((s) => s.title)).toEqual(['Beta', 'alpha', 'zed']);

    const monthly = await getAllSongs({ sortType: 'monthlyMostListened' }, testDb as unknown as DB);
    expect(monthly.data[0].title).toBe('alpha');

    const byArtist = await getAllSongs(
      { sortType: 'artistNameAscending' },
      testDb as unknown as DB
    );
    expect(byArtist.data.map((s) => s.title)).toEqual(['zed', 'alpha', 'Beta']);

    const byAlbum = await getAllSongs({ sortType: 'albumNameAscending' }, testDb as unknown as DB);
    expect(byAlbum.data.map((s) => s.title)).toEqual(['zed', 'alpha', 'Beta']);

    // Favorites sorting
    const favBySkip = await getAllSongsInFavorite(
      'mostSkipped',
      undefined,
      testDb as unknown as DB
    );
    expect(favBySkip.data.map((s) => s.title)).toEqual(['alpha', 'Beta']);

    const favAdded = await getAllSongsInFavorite('addedOrder', undefined, testDb as unknown as DB);
    expect(favAdded.data.map((s) => s.title)).toEqual(['Beta', 'alpha']);

    // History sorting
    await testDb.insert(playHistory).values([
      { songId: alphaSong.id, createdAt: new Date('2026-12-01T08:00:00Z') },
      { songId: zedSong.id, createdAt: new Date('2026-12-01T09:00:00Z') }
    ]);
    const histRecent = await getAllSongsInHistory('addedOrder', undefined, testDb as unknown as DB);
    expect(histRecent.data.map((s) => s.title)).toEqual(['zed', 'alpha']);

    const histAllTime = await getAllSongsInHistory(
      'allTimeMostListened',
      undefined,
      testDb as unknown as DB
    );
    expect(histAllTime.data.map((s) => s.title)).toEqual(['alpha', 'zed']);
  });

  it('sorts albums, artists, genres, and playlists by song count, mostLoved, and case-insensitive name', async () => {
    const [s1, s2, s3] = await testDb
      .insert(songs)
      .values([
        {
          title: 'S1',
          duration: 100,
          path: 'D:/S1.mp3',
          fileCreatedAt: new Date(),
          fileModifiedAt: new Date()
        },
        {
          title: 'S2',
          duration: 100,
          path: 'D:/S2.mp3',
          fileCreatedAt: new Date(),
          fileModifiedAt: new Date()
        },
        {
          title: 'S3',
          duration: 100,
          path: 'D:/S3.mp3',
          fileCreatedAt: new Date(),
          fileModifiedAt: new Date()
        }
      ])
      .returning();

    const [al1, al2] = await testDb
      .insert(albums)
      .values([{ title: 'b album' }, { title: 'A Album' }])
      .returning();
    await testDb.insert(albumsSongs).values([
      { albumId: al1.id, songId: s1.id },
      { albumId: al1.id, songId: s2.id },
      { albumId: al2.id, songId: s3.id }
    ]);

    const albumsAlpha = await getAllAlbums({ sortType: 'aToZ' }, testDb as unknown as DB);
    expect(albumsAlpha.data.map((a) => a.title)).toEqual(['A Album', 'b album']);

    const albumsCount = await getAllAlbums(
      { sortType: 'noOfSongsDescending' },
      testDb as unknown as DB
    );
    expect(albumsCount.data.map((a) => a.title)).toEqual(['b album', 'A Album']);

    const [ar1, ar2] = await testDb
      .insert(artists)
      .values([
        { name: 'b artist', isFavorite: true },
        { name: 'A Artist', isFavorite: false }
      ])
      .returning();
    await testDb.insert(artistsSongs).values([
      { artistId: ar1.id, songId: s1.id },
      { artistId: ar2.id, songId: s2.id },
      { artistId: ar2.id, songId: s3.id }
    ]);

    const artistsLoved = await getAllArtists(
      { sortType: 'mostLovedDescending' },
      testDb as unknown as DB
    );
    expect(artistsLoved.data.map((a) => a.name)).toEqual(['b artist', 'A Artist']);

    const artistsCount = await getAllArtists(
      { sortType: 'noOfSongsDescending' },
      testDb as unknown as DB
    );
    expect(artistsCount.data.map((a) => a.name)).toEqual(['A Artist', 'b artist']);

    const [g1, g2] = await testDb
      .insert(genres)
      .values([{ name: 'Rock' }, { name: 'ambient' }])
      .returning();
    await testDb.insert(genresSongs).values([
      { genreId: g1.id, songId: s1.id },
      { genreId: g1.id, songId: s2.id },
      { genreId: g2.id, songId: s3.id }
    ]);

    const genresAlpha = await getAllGenres({ sortType: 'aToZ' }, testDb as unknown as DB);
    expect(genresAlpha.data.map((g) => g.name)).toEqual(['ambient', 'Rock']);

    const genresCount = await getAllGenres(
      { sortType: 'noOfSongsDescending' },
      testDb as unknown as DB
    );
    expect(genresCount.data.map((g) => g.name)).toEqual(['Rock', 'ambient']);

    const [p1, p2] = await testDb
      .insert(playlists)
      .values([{ name: 'Workout' }, { name: 'chill' }])
      .returning();
    await testDb.insert(playlistsSongs).values([
      { playlistId: p1.id, songId: s1.id },
      { playlistId: p1.id, songId: s2.id },
      { playlistId: p2.id, songId: s3.id }
    ]);

    const playlistsAlpha = await getAllPlaylists({ sortType: 'aToZ' }, testDb as unknown as DB);
    expect(playlistsAlpha.data.map((p) => p.name)).toEqual(['chill', 'Workout']);

    const playlistsCount = await getAllPlaylists(
      { sortType: 'noOfSongsDescending' },
      testDb as unknown as DB
    );
    expect(playlistsCount.data.map((p) => p.name)).toEqual(['Workout', 'chill']);
  });
});
