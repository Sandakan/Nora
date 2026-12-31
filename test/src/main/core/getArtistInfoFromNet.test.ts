import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import getArtistInfoFromNet, {
  resetMusicBrainzRateLimitForTest
} from '../../../../src/main/core/getArtistInfoFromNet';
import { getArtistById } from '../../../../src/main/db/queries/artists';
import { checkIfConnectedToInternet, dataUpdateEvent } from '../../../../src/main/main';
import generatePalette from '../../../../src/main/other/generatePalette';
import { getArtistOnlineInfoFromListenBrainz } from '../../../../src/main/other/listenBrainz/getOnlineInfo';
import { convertToArtist } from '../../../../src/main/utils/convert';

vi.mock('../../../../src/main/logger', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }
}));
vi.mock('../../../../src/main/db/db', () => ({
  db: {
    transaction: vi.fn(async (cb: (trx: unknown) => Promise<unknown>) => cb({}))
  }
}));
vi.mock('../../../../src/main/db/queries/artists', () => ({
  getArtistById: vi.fn()
}));
vi.mock('../../../../src/main/db/queries/artworks', () => ({
  saveArtworks: vi.fn().mockResolvedValue([{ id: 1 }]),
  linkArtworksToArtist: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../../../src/main/main', () => ({
  checkIfConnectedToInternet: vi.fn().mockReturnValue(true),
  dataUpdateEvent: vi.fn()
}));
vi.mock('../../../../src/main/other/generatePalette', () => ({
  default: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../../../src/main/other/listenBrainz/getOnlineInfo', () => ({
  getArtistOnlineInfoFromListenBrainz: vi.fn().mockResolvedValue(undefined)
}));
vi.mock('../../../../src/main/utils/convert', () => ({
  convertToArtist: vi.fn()
}));

const makeSavableArtist = (overrides: Partial<SavableArtist> = {}): SavableArtist => ({
  artistId: 199,
  name: 'Daft Punk',
  mbid: '056e4f3e-d505-4dad-8ec1-d04f521cbb56',
  isAFavorite: false,
  songs: [{ songId: 1, title: 'One More Time' }],
  artworkName: undefined,
  ...overrides
});

describe('getArtistInfoFromNet', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    resetMusicBrainzRateLimitForTest();
    vi.mocked(checkIfConnectedToInternet).mockReturnValue(true);
    vi.mocked(getArtistOnlineInfoFromListenBrainz).mockResolvedValue(undefined);
    vi.mocked(generatePalette).mockResolvedValue(undefined);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('resolves exact Deezer artist artworks via MusicBrainz url-rels without text search', async () => {
    vi.mocked(getArtistById).mockResolvedValue({ id: 199 } as never);
    vi.mocked(convertToArtist).mockReturnValue(
      makeSavableArtist({
        name: 'The Chainsmokers',
        mbid: '91a81925-92f9-4fc9-b897-93cf01226282'
      })
    );

    const fetchMock = vi.fn().mockImplementation(async (input: string | URL) => {
      const url = input.toString();
      if (url.startsWith('https://musicbrainz.org/ws/2/artist/')) {
        return new Response(
          JSON.stringify({
            name: 'The Chainsmokers',
            relations: [
              { url: { resource: 'https://www.deezer.com/artist/4104927' }, ended: false }
            ]
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url === 'https://api.deezer.com/artist/4104927') {
        return new Response(
          JSON.stringify({
            id: 4104927,
            name: 'The Chainsmokers',
            nb_fan: 5000000,
            picture_small: 'https://cdn-images.dzcdn.net/images/artist/abc/56x56.jpg',
            picture_medium: 'https://cdn-images.dzcdn.net/images/artist/abc/250x250.jpg',
            picture_xl: 'https://cdn-images.dzcdn.net/images/artist/abc/1000x1000.jpg'
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const result = await getArtistInfoFromNet(199);

    expect(result.artistArtworks).toEqual({
      picture_small: 'https://cdn-images.dzcdn.net/images/artist/abc/56x56.jpg',
      picture_medium: 'https://cdn-images.dzcdn.net/images/artist/abc/250x250.jpg',
      picture_xl: 'https://cdn-images.dzcdn.net/images/artist/abc/1000x1000.jpg'
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((fetchMock.mock.calls[0][1] as RequestInit).headers).toEqual(
      expect.objectContaining({ 'User-Agent': expect.stringMatching(/^Nora\//) })
    );
    expect(dataUpdateEvent).toHaveBeenCalledWith('artists/artworks', [199]);
  });

  it('skips placeholder images and sorts multiple Deezer relations by closest name match + nb_fan', async () => {
    vi.mocked(getArtistById).mockResolvedValue({ id: 200 } as never);
    vi.mocked(convertToArtist).mockReturnValue(makeSavableArtist({ artistId: 200 }));

    const fetchMock = vi.fn().mockImplementation(async (input: string | URL) => {
      const url = input.toString();
      if (url.startsWith('https://musicbrainz.org/ws/2/artist/')) {
        return new Response(
          JSON.stringify({
            name: 'Daft Punk',
            relations: [
              { url: { resource: 'https://www.deezer.com/artist/1477045' }, ended: false },
              { url: { resource: 'https://www.deezer.com/artist/999999' }, ended: false },
              { url: { resource: 'https://www.deezer.com/artist/27' }, ended: false }
            ]
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url === 'https://api.deezer.com/artist/1477045') {
        return new Response(
          JSON.stringify({
            id: 1477045,
            name: 'Daft Punk - Stardust',
            nb_fan: 8619,
            picture_small: 'https://cdn-images.dzcdn.net/images/artist//56x56.jpg',
            picture_medium: 'https://cdn-images.dzcdn.net/images/artist//250x250.jpg',
            picture_xl: 'https://cdn-images.dzcdn.net/images/artist//1000x1000.jpg'
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url === 'https://api.deezer.com/artist/999999') {
        return new Response(
          JSON.stringify({
            id: 999999,
            name: 'Daft Punk Tribute',
            nb_fan: 9999999,
            picture_small: 'https://cdn-images.dzcdn.net/images/artist/tribute/56x56.jpg',
            picture_medium: 'https://cdn-images.dzcdn.net/images/artist/tribute/250x250.jpg',
            picture_xl: 'https://cdn-images.dzcdn.net/images/artist/tribute/1000x1000.jpg'
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url === 'https://api.deezer.com/artist/27') {
        return new Response(
          JSON.stringify({
            id: 27,
            name: 'Daft Punk',
            nb_fan: 5251666,
            picture_small: 'https://cdn-images.dzcdn.net/images/artist/638e69/56x56.jpg',
            picture_medium: 'https://cdn-images.dzcdn.net/images/artist/638e69/250x250.jpg',
            picture_xl: 'https://cdn-images.dzcdn.net/images/artist/638e69/1000x1000.jpg'
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const result = await getArtistInfoFromNet(200);

    expect(result.artistArtworks?.picture_xl).toBe(
      'https://cdn-images.dzcdn.net/images/artist/638e69/1000x1000.jpg'
    );
  });

  it('falls back to Deezer text search when MusicBrainz returns 404', async () => {
    vi.mocked(getArtistById).mockResolvedValue({ id: 201 } as never);
    vi.mocked(convertToArtist).mockReturnValue(
      makeSavableArtist({ artistId: 201, name: 'Major Lazer', mbid: '75be165a-0000' })
    );

    const fetchMock = vi.fn().mockImplementation(async (input: string | URL) => {
      const url = input.toString();
      if (url.startsWith('https://musicbrainz.org/ws/2/artist/')) {
        return new Response('Not Found', { status: 404 });
      }
      if (url.startsWith('https://api.deezer.com/search/artist')) {
        return new Response(
          JSON.stringify({
            total: 1,
            data: [
              {
                id: 300,
                name: 'Major Lazer',
                nb_fan: 2000000,
                picture_small: 'https://cdn-images.dzcdn.net/images/artist/ml/56x56.jpg',
                picture_medium: 'https://cdn-images.dzcdn.net/images/artist/ml/250x250.jpg',
                picture_xl: 'https://cdn-images.dzcdn.net/images/artist/ml/1000x1000.jpg'
              }
            ]
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });
    globalThis.fetch = fetchMock as typeof fetch;

    const result = await getArtistInfoFromNet(201);

    expect(result.artistArtworks?.picture_medium).toBe(
      'https://cdn-images.dzcdn.net/images/artist/ml/250x250.jpg'
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('deduplicates concurrent getArtistInfoFromNet calls for the same artistId', async () => {
    vi.mocked(getArtistById).mockResolvedValue({ id: 202 } as never);
    vi.mocked(convertToArtist).mockReturnValue(
      makeSavableArtist({ artistId: 202, mbid: undefined, name: 'Concurrent Artist' })
    );

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          total: 1,
          data: [
            {
              id: 500,
              name: 'Concurrent Artist',
              nb_fan: 1000,
              picture_small: 'https://cdn-images.dzcdn.net/images/artist/ca/56x56.jpg',
              picture_medium: 'https://cdn-images.dzcdn.net/images/artist/ca/250x250.jpg',
              picture_xl: 'https://cdn-images.dzcdn.net/images/artist/ca/1000x1000.jpg'
            }
          ]
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    );
    globalThis.fetch = fetchMock as typeof fetch;

    const [a, b, c] = await Promise.all([
      getArtistInfoFromNet(202),
      getArtistInfoFromNet(202),
      getArtistInfoFromNet(202)
    ]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
    expect(b).toEqual(c);
  });
});
