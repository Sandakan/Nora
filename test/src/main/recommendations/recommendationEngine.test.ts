import { describe, expect, it, vi } from 'vitest';

vi.mock('@main/logger', () => ({
  default: {
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn()
  }
}));

vi.mock('@main/db/db', () => ({
  db: {
    query: {
      playEvents: { findMany: vi.fn().mockResolvedValue([]) },
      songs: { findMany: vi.fn().mockResolvedValue([]) },
      skipEvents: { findMany: vi.fn().mockResolvedValue([]) },
      songAudioFeatures: {
        findFirst: vi.fn().mockResolvedValue(null),
        findMany: vi.fn().mockResolvedValue([])
      },
      genresSongs: { findMany: vi.fn().mockResolvedValue([]) },
      artistsSongs: { findMany: vi.fn().mockResolvedValue([]) }
    }
  }
}));

vi.mock('../../../../src/main/core/getSongInfo', () => ({
  default: vi.fn().mockResolvedValue([])
}));

import {
  averageVectors,
  euclideanDistance,
  getCircadianTimeBlock,
  parseVector,
  getPersonalizedRecommendations,
  getSimilarSongsForTrack,
  getSongRadioQueue
} from '../../../../src/main/recommendations/recommendationEngine';

describe('recommendationEngine helpers', () => {
  describe('parseVector', () => {
    it('should parse valid cube string into array of numbers', () => {
      const vecStr = '(0.12, 0.45, 0.88, 0.33)';
      const parsed = parseVector(vecStr);
      expect(parsed).toEqual([0.12, 0.45, 0.88, 0.33]);
    });

    it('should return number array as is if already array', () => {
      const arr = [0.1, 0.2, 0.3];
      expect(parseVector(arr)).toEqual([0.1, 0.2, 0.3]);
    });

    it('should return null for invalid strings or empty values', () => {
      expect(parseVector('')).toBeNull();
      expect(parseVector('()')).toBeNull();
      expect(parseVector('(abc,def)')).toBeNull();
      expect(parseVector(null)).toBeNull();
      expect(parseVector(undefined)).toBeNull();
      expect(parseVector(123)).toBeNull();
    });
  });

  describe('euclideanDistance', () => {
    it('should return 0 for identical vectors', () => {
      const v = [0.2, 0.5, 0.8];
      expect(euclideanDistance(v, v)).toBe(0);
    });

    it('should correctly calculate Euclidean distance for known points', () => {
      // 3-4-5 triangle
      const a = [0, 0];
      const b = [3, 4];
      expect(euclideanDistance(a, b)).toBeCloseTo(5.0);
    });

    it('should handle multi-dimensional vectors', () => {
      const a = [1, 1, 1, 1];
      const b = [2, 2, 2, 2];
      expect(euclideanDistance(a, b)).toBeCloseTo(2.0); // sqrt(4 * 1^2) = 2
    });
  });

  describe('averageVectors', () => {
    it('should calculate the centroid of vectors correctly', () => {
      const v1 = [0.2, 0.4, 0.6];
      const v2 = [0.4, 0.6, 0.8];
      const avg = averageVectors([v1, v2]);
      expect(avg).toEqual([0.3, 0.5, 0.7]);
    });

    it('should return null for empty array', () => {
      expect(averageVectors([])).toBeNull();
    });
  });

  describe('getCircadianTimeBlock', () => {
    it('should return Morning Flow for 07:00', () => {
      const block = getCircadianTimeBlock(7);
      expect(block.label).toBe('Morning Flow');
      expect(block.blockStart).toBe(5);
      expect(block.blockEnd).toBe(10);
    });

    it('should return Midday Focus for 12:00', () => {
      const block = getCircadianTimeBlock(12);
      expect(block.label).toBe('Midday Focus');
    });

    it('should return Afternoon Groove for 16:00', () => {
      const block = getCircadianTimeBlock(16);
      expect(block.label).toBe('Afternoon Groove');
    });

    it('should return Evening Chill for 20:00', () => {
      const block = getCircadianTimeBlock(20);
      expect(block.label).toBe('Evening Chill');
    });

    it('should return Late Night Vibe for 01:00 and 23:00', () => {
      expect(getCircadianTimeBlock(23).label).toBe('Late Night Vibe');
      expect(getCircadianTimeBlock(1).label).toBe('Late Night Vibe');
    });
  });

  describe('engine query methods', () => {
    it('should handle getPersonalizedRecommendations gracefully when DB is empty', async () => {
      const recs = await getPersonalizedRecommendations({ limit: 10 });
      expect(Array.isArray(recs)).toBe(true);
      expect(recs.length).toBe(0);
    });

    it('should handle getSimilarSongsForTrack gracefully when no features exist', async () => {
      const similar = await getSimilarSongsForTrack(123, 5);
      expect(Array.isArray(similar)).toBe(true);
      expect(similar.length).toBe(0);
    });

    it('should handle getSongRadioQueue gracefully with empty library', async () => {
      const queue = await getSongRadioQueue(123, 10);
      expect(Array.isArray(queue)).toBe(true);
      expect(queue.length).toBe(0);
    });

    it('should sequence radio queue without mutating candidate vectors in-place', async () => {
      const { db } = await import('@main/db/db');
      const candidate1Vec = '(0.1,0.1,0.1,0.1,0.1,0.1,0.1,0.1,0.1,0.1,0.1,0.1,0.1,0.1)';
      const candidate2Vec = '(0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2)';
      const candidate3Vec = '(0.9,0.9,0.9,0.9,0.9,0.9,0.9,0.9,0.9,0.9,0.9,0.9,0.9,0.9)';

      vi.mocked(db.query.songAudioFeatures.findFirst).mockResolvedValueOnce({
        songId: 1,
        featureVector: candidate1Vec
      } as unknown as Awaited<ReturnType<typeof db.query.songAudioFeatures.findFirst>>);

      vi.mocked(db.query.songAudioFeatures.findMany).mockResolvedValueOnce([
        { songId: 1, featureVector: candidate1Vec },
        { songId: 2, featureVector: candidate2Vec },
        { songId: 3, featureVector: candidate3Vec }
      ] as unknown as Awaited<ReturnType<typeof db.query.songAudioFeatures.findMany>>);

      const queue = await getSongRadioQueue(1, 2);
      expect(queue).toEqual([2, 3]);
    });

    it('should boost similar songs that share local genres and artists', async () => {
      const { db } = await import('@main/db/db');
      const getSongInfo = (await import('../../../../src/main/core/getSongInfo')).default;

      const seedVec = '(0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0)';
      vi.mocked(db.query.songAudioFeatures.findFirst).mockResolvedValueOnce({
        songId: 1,
        featureVector: seedVec
      } as unknown as Awaited<ReturnType<typeof db.query.songAudioFeatures.findFirst>>);

      vi.mocked(db.query.songAudioFeatures.findMany).mockResolvedValueOnce([
        { songId: 1, featureVector: seedVec },
        { songId: 2, featureVector: seedVec },
        { songId: 3, featureVector: seedVec }
      ] as unknown as Awaited<ReturnType<typeof db.query.songAudioFeatures.findMany>>);

      // Seed genres/artists vs candidate genres/artists
      vi.mocked(db.query.genresSongs.findMany)
        .mockResolvedValueOnce([{ genreId: 10 }] as unknown as Awaited<
          ReturnType<typeof db.query.genresSongs.findMany>
        >)
        .mockResolvedValueOnce([{ songId: 2, genreId: 10 }] as unknown as Awaited<
          ReturnType<typeof db.query.genresSongs.findMany>
        >);

      vi.mocked(db.query.artistsSongs.findMany)
        .mockResolvedValueOnce([{ artistId: 20 }] as unknown as Awaited<
          ReturnType<typeof db.query.artistsSongs.findMany>
        >)
        .mockResolvedValueOnce([{ songId: 2, artistId: 20 }] as unknown as Awaited<
          ReturnType<typeof db.query.artistsSongs.findMany>
        >);

      vi.mocked(getSongInfo).mockResolvedValueOnce([
        { songId: 2, title: 'Same Genre & Artist', isBlacklisted: false } as SongData,
        { songId: 3, title: 'Acoustic Only', isBlacklisted: false } as SongData
      ]);

      const similar = await getSimilarSongsForTrack(1, 5);
      expect(similar).toHaveLength(2);
      expect(similar[0].song.songId).toBe(2);
      expect(similar[0].matchType).toBe('genre');
      expect(similar[0].score).toBeGreaterThan(similar[1].score);
      expect(similar[1].matchType).toBe('acoustic');
    });

    it('should score personalized recommendations using acoustic + local genre + novelty', async () => {
      const { db } = await import('@main/db/db');
      const getSongInfo = (await import('../../../../src/main/core/getSongInfo')).default;

      const seedVec = '(0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0)';
      vi.mocked(db.query.songAudioFeatures.findMany)
        .mockResolvedValueOnce([{ songId: 1, featureVector: seedVec }] as unknown as Awaited<
          ReturnType<typeof db.query.songAudioFeatures.findMany>
        >)
        .mockResolvedValueOnce([
          { songId: 2, featureVector: seedVec },
          { songId: 3, featureVector: seedVec }
        ] as unknown as Awaited<ReturnType<typeof db.query.songAudioFeatures.findMany>>);

      vi.mocked(db.query.genresSongs.findMany)
        .mockResolvedValueOnce([{ genreId: 10 }] as unknown as Awaited<
          ReturnType<typeof db.query.genresSongs.findMany>
        >)
        .mockResolvedValueOnce([{ songId: 2, genreId: 10 }] as unknown as Awaited<
          ReturnType<typeof db.query.genresSongs.findMany>
        >);

      vi.mocked(getSongInfo).mockResolvedValueOnce([
        {
          songId: 2,
          title: 'Genre Match',
          artists: [{ artistId: 1, name: 'Artist A' }],
          isBlacklisted: false
        } as SongData,
        {
          songId: 3,
          title: 'No Genre Match',
          artists: [{ artistId: 2, name: 'Artist B' }],
          isBlacklisted: false
        } as SongData
      ]);

      const recs = await getPersonalizedRecommendations({ limit: 5, sessionSeedSongIds: [1] });
      expect(recs).toHaveLength(2);
      expect(recs[0].song.songId).toBe(2);
      expect(recs[0].score).toBeGreaterThan(recs[1].score);
    });

    it('should exclude disliked songs from personalized recommendations, similar tracks, and radio queues', async () => {
      const { db } = await import('@main/db/db');
      const getSongInfo = (await import('../../../../src/main/core/getSongInfo')).default;

      const seedVec = '(0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0.5,0)';
      const dislikedVec = '(0.51,0.51,0.51,0.51,0.51,0.51,0.51,0.51,0.51,0.51,0.51,0.51,0.51,0)';
      const okVec = '(0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0.8,0)';

      vi.mocked(db.query.songs.findMany).mockImplementation((async (opts?: {
        where?: Record<string, unknown>;
      }) => {
        if (opts?.where?.reaction === 'disliked') return [{ id: 2 }];
        if (opts?.where?.OR) return [{ id: 2 }];
        return [];
      }) as never);

      // 1. Radio queue excludes song 2 even though it is closest to seed 1
      vi.mocked(db.query.songAudioFeatures.findFirst).mockResolvedValueOnce({
        songId: 1,
        featureVector: seedVec
      } as unknown as Awaited<ReturnType<typeof db.query.songAudioFeatures.findFirst>>);
      vi.mocked(db.query.songAudioFeatures.findMany).mockResolvedValueOnce([
        { songId: 1, featureVector: seedVec },
        { songId: 2, featureVector: dislikedVec },
        { songId: 3, featureVector: okVec }
      ] as unknown as Awaited<ReturnType<typeof db.query.songAudioFeatures.findMany>>);

      const radio = await getSongRadioQueue(1, 5);
      expect(radio).toEqual([3]);

      // 2. Similar tracks excludes song 2
      vi.mocked(db.query.songAudioFeatures.findFirst).mockResolvedValueOnce({
        songId: 1,
        featureVector: seedVec
      } as unknown as Awaited<ReturnType<typeof db.query.songAudioFeatures.findFirst>>);
      vi.mocked(db.query.songAudioFeatures.findMany).mockResolvedValueOnce([
        { songId: 1, featureVector: seedVec },
        { songId: 2, featureVector: dislikedVec },
        { songId: 3, featureVector: okVec }
      ] as unknown as Awaited<ReturnType<typeof db.query.songAudioFeatures.findMany>>);
      vi.mocked(getSongInfo).mockResolvedValueOnce([
        {
          songId: 3,
          title: 'Eligible Track',
          isBlacklisted: false,
          reaction: 'neutral'
        } as SongData
      ]);

      const similar = await getSimilarSongsForTrack(1, 5);
      expect(similar.map((s) => s.song.songId)).toEqual([3]);

      // 3. Personalized recommendations excludes song 2
      vi.mocked(db.query.songAudioFeatures.findMany)
        .mockResolvedValueOnce([
          { songId: 1, featureVector: seedVec },
          { songId: 2, featureVector: dislikedVec }
        ] as unknown as Awaited<ReturnType<typeof db.query.songAudioFeatures.findMany>>)
        .mockResolvedValueOnce([
          { songId: 2, featureVector: dislikedVec },
          { songId: 3, featureVector: okVec }
        ] as unknown as Awaited<ReturnType<typeof db.query.songAudioFeatures.findMany>>);
      vi.mocked(getSongInfo).mockResolvedValueOnce([
        {
          songId: 3,
          title: 'Eligible Rec',
          artists: [{ artistId: 1, name: 'Artist' }],
          isBlacklisted: false,
          reaction: 'neutral'
        } as SongData
      ]);

      const recs = await getPersonalizedRecommendations({ limit: 5, sessionSeedSongIds: [1] });
      expect(recs.map((r) => r.song.songId)).toEqual([3]);

      vi.mocked(db.query.songs.findMany).mockResolvedValue([]);
    });
  });
});
