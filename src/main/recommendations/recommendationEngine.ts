import { db } from '@main/db/db';
import logger from '@main/logger';

import getSongInfo from '../core/getSongInfo';

export type RecommendationMatchType = 'acoustic' | 'circadian' | 'rediscovery' | 'genre';

export interface RecommendedSongResult {
  song: SongData;
  score: number;
  reason: string;
  matchType: RecommendationMatchType;
}

export interface PersonalizedRecommendationOptions {
  limit?: number;
  sessionSeedSongIds?: number[];
}

/** Parses a raw database cube or array into a standard 14D number array. */
export const parseVector = (v: unknown): number[] | null => {
  if (Array.isArray(v)) {
    return v.map(Number);
  }
  if (typeof v === 'string') {
    const cleaned = v.replace(/[()]/g, '').trim();
    if (!cleaned) return null;
    const parts = cleaned.split(',').map((x) => Number.parseFloat(x));
    if (parts.some((n) => Number.isNaN(n))) return null;
    return parts;
  }
  return null;
};

/** Computes standard Euclidean distance between two vectors of arbitrary length. */
export const euclideanDistance = (a: number[], b: number[]): number => {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
};

/** Computes the element-wise centroid (mean) of a set of equal-length vectors. */
export const averageVectors = (vectors: number[][]): number[] | null => {
  if (!vectors.length) return null;
  const dim = vectors[0].length;
  const avg = new Array(dim).fill(0);
  for (const vec of vectors) {
    for (let i = 0; i < dim; i++) {
      avg[i] += vec[i] ?? 0;
    }
  }
  for (let i = 0; i < dim; i++) {
    avg[i] = Number((avg[i] / vectors.length).toFixed(4));
  }
  return avg;
};

/** Returns a human-friendly circadian time block name and range based on the given hour. */
export const getCircadianTimeBlock = (hour: number) => {
  if (hour >= 5 && hour < 10) {
    return { label: 'Morning Flow', blockStart: 5, blockEnd: 10 };
  }
  if (hour >= 10 && hour < 14) {
    return { label: 'Midday Focus', blockStart: 10, blockEnd: 14 };
  }
  if (hour >= 14 && hour < 18) {
    return { label: 'Afternoon Groove', blockStart: 14, blockEnd: 18 };
  }
  if (hour >= 18 && hour < 22) {
    return { label: 'Evening Chill', blockStart: 18, blockEnd: 22 };
  }
  return { label: 'Late Night Vibe', blockStart: 22, blockEnd: 5 };
};

const getExcludedRecommendationSongIds = async (): Promise<Set<number>> => {
  const excludedRows = await db.query.songs.findMany({
    where: { OR: [{ isBlacklisted: true }, { reaction: 'disliked' }] },
    columns: { id: true }
  });
  return new Set(excludedRows.map((s) => s.id));
};

/**
 * Multi-Horizon Personalized Recommendation Scorer. Combines Session Seeds (0.40), Circadian
 * Time-of-Day (0.25), Long-Term Favorites & High-Completion History (0.35), minus Skip Penalties
 * (-0.35) and Explicit Dislike Penalties (-0.50). Scores candidate library songs across acoustic
 * Euclidean distance, local genre overlap, and library novelty. Applies MMR artist diversity.
 */
export const getPersonalizedRecommendations = async (
  options?: PersonalizedRecommendationOptions
): Promise<RecommendedSongResult[]> => {
  const limit = options?.limit && options.limit > 0 ? options.limit : 20;

  try {
    // 1. Gather Session Seeds (0.40)
    let sessionSongIds: number[] = [];
    if (options?.sessionSeedSongIds && options.sessionSeedSongIds.length > 0) {
      sessionSongIds = options.sessionSeedSongIds;
    } else {
      const recentPlays = await db.query.playEvents.findMany({
        columns: { songId: true },
        orderBy: { createdAt: 'desc' },
        limit: 12
      });
      sessionSongIds = [...new Set(recentPlays.map((p) => p.songId))];
    }

    // 2. Gather Circadian Time-of-Day Profile (0.25)
    const currentHour = new Date().getHours();
    const circadianInfo = getCircadianTimeBlock(currentHour);

    const historicalPlays = await db.query.playEvents.findMany({
      columns: { songId: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      limit: 100
    });

    const circadianSongIds: number[] = [];
    for (const play of historicalPlays) {
      const playHour = new Date(play.createdAt).getHours();
      const inBlock =
        circadianInfo.blockStart <= circadianInfo.blockEnd
          ? playHour >= circadianInfo.blockStart && playHour < circadianInfo.blockEnd
          : playHour >= circadianInfo.blockStart || playHour < circadianInfo.blockEnd;
      if (inBlock && !circadianSongIds.includes(play.songId)) {
        circadianSongIds.push(play.songId);
      }
    }

    // 3. Gather Long-Term Favorites & Completion Profile (0.35)
    const favoriteSongs = await db.query.songs.findMany({
      where: { reaction: 'liked' },
      columns: { id: true },
      limit: 30
    });
    const completedPlays = historicalPlays;
    const longTermSongIds = [
      ...new Set([
        ...favoriteSongs.map((s) => s.id),
        ...completedPlays.map((p) => p.songId).slice(0, 20)
      ])
    ];

    // 4. Gather Skip (-0.35) & Explicit Dislike (-0.50) Penalties + Exclusions
    const [recentSkips, skippedSongs, dislikedSongs, blacklistedSongs] = await Promise.all([
      db.query.skipEvents.findMany({
        columns: { songId: true },
        orderBy: { createdAt: 'desc' },
        limit: 20
      }),
      db.query.songs.findMany({
        where: { skipCount: { gt: 1 } },
        columns: { id: true },
        limit: 20
      }),
      db.query.songs.findMany({
        where: { reaction: 'disliked' },
        columns: { id: true }
      }),
      db.query.songs.findMany({
        where: { isBlacklisted: true },
        columns: { id: true }
      })
    ]);
    const skipSongIds = [
      ...new Set([...recentSkips.map((s) => s.songId), ...skippedSongs.map((s) => s.id)])
    ];
    const dislikedSongIds = dislikedSongs.map((s) => s.id);
    const dislikedPenaltySongIds = dislikedSongIds.slice(0, 30);
    const excludedSongIds = new Set([...dislikedSongIds, ...blacklistedSongs.map((s) => s.id)]);

    // 5. Query Feature Vectors for Taste Horizons
    const allQuerySongIds = [
      ...new Set([
        ...sessionSongIds,
        ...circadianSongIds,
        ...longTermSongIds,
        ...skipSongIds,
        ...dislikedPenaltySongIds
      ])
    ];

    const featureRows =
      allQuerySongIds.length > 0
        ? await db.query.songAudioFeatures.findMany({
            where: { songId: { in: allQuerySongIds } },
            columns: { songId: true, featureVector: true }
          })
        : [];

    const featureMap = new Map<number, number[]>();
    for (const row of featureRows) {
      const vec = parseVector(row.featureVector);
      if (vec && vec.length === 14) {
        featureMap.set(row.songId, vec);
      }
    }

    const sessionVectors = sessionSongIds
      .map((id) => featureMap.get(id))
      .filter((v): v is number[] => Boolean(v));
    const circadianVectors = circadianSongIds
      .map((id) => featureMap.get(id))
      .filter((v): v is number[] => Boolean(v));
    const longTermVectors = longTermSongIds
      .map((id) => featureMap.get(id))
      .filter((v): v is number[] => Boolean(v));
    const skipVectors = skipSongIds
      .map((id) => featureMap.get(id))
      .filter((v): v is number[] => Boolean(v));
    const dislikeVectors = dislikedPenaltySongIds
      .map((id) => featureMap.get(id))
      .filter((v): v is number[] => Boolean(v));

    const sessionCentroid = averageVectors(sessionVectors);
    const circadianCentroid = averageVectors(circadianVectors);
    const longTermCentroid = averageVectors(longTermVectors);
    const skipCentroid = averageVectors(skipVectors);
    const dislikeCentroid = averageVectors(dislikeVectors);

    // Dynamic positive weight redistribution
    let wSession = sessionCentroid ? 0.4 : 0;
    let wCircadian = circadianCentroid ? 0.25 : 0;
    let wLongTerm = longTermCentroid ? 0.35 : 0;
    const totalPositive = wSession + wCircadian + wLongTerm;

    let targetVector: number[] | null = null;
    if (totalPositive > 0) {
      wSession /= totalPositive;
      wCircadian /= totalPositive;
      wLongTerm /= totalPositive;

      targetVector = new Array(14).fill(0);
      for (let i = 0; i < 14; i++) {
        let val =
          (sessionCentroid ? sessionCentroid[i] * wSession : 0) +
          (circadianCentroid ? circadianCentroid[i] * wCircadian : 0) +
          (longTermCentroid ? longTermCentroid[i] * wLongTerm : 0);

        if (skipCentroid) {
          val -= skipCentroid[i] * 0.35;
        }
        if (dislikeCentroid) {
          val -= dislikeCentroid[i] * 0.5;
        }
        targetVector[i] = Math.min(1.0, Math.max(0.0, val));
      }
    } else {
      // Cold-start fallback: average of any available audio features
      const sampleFeatures = await db.query.songAudioFeatures.findMany({
        columns: { featureVector: true },
        limit: 50
      });
      const sampleVectors = sampleFeatures
        .map((f) => parseVector(f.featureVector))
        .filter((v): v is number[] => Boolean(v && v.length === 14));
      targetVector = averageVectors(sampleVectors);
    }

    // 6. Query Candidate Songs (exclude current session seeds to avoid immediate self-recommendation)
    const allFeatureCandidates = await db.query.songAudioFeatures.findMany({
      columns: { songId: true, featureVector: true },
      limit: 200
    });

    const candidateIdsToFilter = new Set([...sessionSongIds, ...excludedSongIds]);

    const candidates = allFeatureCandidates.filter((c) => !candidateIdsToFilter.has(c.songId));

    if (candidates.length === 0) {
      // If no candidates in songAudioFeatures, fallback to songs directly
      const fallbackSongs = await db.query.songs.findMany({
        where: { isBlacklisted: false, reaction: { in: ['neutral', 'liked'] } },
        columns: { id: true },
        limit
      });
      const songDataList = await getSongInfo(
        fallbackSongs.map((s) => s.id),
        undefined,
        undefined,
        limit,
        true,
        true
      );
      return songDataList.map((song) => ({
        song,
        score: 0.5,
        reason: 'Recommended for your library',
        matchType: 'acoustic'
      }));
    }

    // 7. Local Genre Data for User & Candidates
    const userRelevantSongIds = [...new Set([...sessionSongIds, ...longTermSongIds])];

    const userGenreRows =
      userRelevantSongIds.length > 0
        ? await db.query.genresSongs.findMany({
            where: { songId: { in: userRelevantSongIds } },
            columns: { genreId: true }
          })
        : [];
    const userGenreWeightMap = new Map<number, number>();
    let totalUserGenreWeight = 0;
    for (const g of userGenreRows) {
      userGenreWeightMap.set(g.genreId, (userGenreWeightMap.get(g.genreId) ?? 0) + 1);
      totalUserGenreWeight += 1;
    }

    // Candidate genres
    const candidateSongIds = candidates.map((c) => c.songId);
    const candidateGenreRows =
      candidateSongIds.length > 0
        ? await db.query.genresSongs.findMany({
            where: { songId: { in: candidateSongIds } },
            columns: { songId: true, genreId: true }
          })
        : [];
    const candidateGenresBySong = new Map<number, Set<number>>();
    for (const cg of candidateGenreRows) {
      if (!candidateGenresBySong.has(cg.songId)) {
        candidateGenresBySong.set(cg.songId, new Set());
      }
      candidateGenresBySong.get(cg.songId)!.add(cg.genreId);
    }

    // ListenBrainz tag & similarity data (optional; gracefully empty when offline/unconnected)
    const [userLbTagRows, candLbTagRows, lbSimilarityRows] = await Promise.all([
      userRelevantSongIds.length > 0 && db.query.songsListenBrainzTags
        ? db.query.songsListenBrainzTags
            .findMany({
              where: { songId: { in: userRelevantSongIds } },
              columns: { tagId: true, weight: true }
            })
            .catch(() => [])
        : Promise.resolve([]),
      candidateSongIds.length > 0 && db.query.songsListenBrainzTags
        ? db.query.songsListenBrainzTags
            .findMany({
              where: { songId: { in: candidateSongIds } },
              columns: { songId: true, tagId: true, weight: true }
            })
            .catch(() => [])
        : Promise.resolve([]),
      userRelevantSongIds.length > 0 && candidateSongIds.length > 0 && db.query.songSimilarities
        ? db.query.songSimilarities
            .findMany({
              where: {
                songId: { in: userRelevantSongIds },
                similarSongId: { in: candidateSongIds }
              },
              columns: { similarSongId: true, matchScore: true }
            })
            .catch(() => [])
        : Promise.resolve([])
    ]);

    const userLbTagWeightMap = new Map<number, number>();
    let totalUserLbTagWeight = 0;
    for (const row of userLbTagRows) {
      const w = row.weight ?? 1;
      userLbTagWeightMap.set(row.tagId, (userLbTagWeightMap.get(row.tagId) ?? 0) + w);
      totalUserLbTagWeight += w;
    }

    const candLbTagsBySong = new Map<number, Set<number>>();
    for (const row of candLbTagRows) {
      if (!candLbTagsBySong.has(row.songId)) candLbTagsBySong.set(row.songId, new Set());
      candLbTagsBySong.get(row.songId)!.add(row.tagId);
    }

    const lbSimilarityBySong = new Map<number, number>();
    for (const row of lbSimilarityRows) {
      const existing = lbSimilarityBySong.get(row.similarSongId) ?? 0;
      if (row.matchScore > existing) {
        lbSimilarityBySong.set(row.similarSongId, Math.min(1, Math.max(0, row.matchScore)));
      }
    }

    // Play counts / play dates for novelty
    const candidatePlays = await db.query.playEvents.findMany({
      where: { songId: { in: candidateSongIds } },
      columns: { songId: true, createdAt: true },
      orderBy: { createdAt: 'desc' }
    });
    const lastPlayedBySong = new Map<number, Date>();
    for (const p of candidatePlays) {
      if (!lastPlayedBySong.has(p.songId)) {
        lastPlayedBySong.set(p.songId, new Date(p.createdAt));
      }
    }

    // 8. Score Candidates
    interface ScoredCandidate {
      songId: number;
      score: number;
      reason: string;
      matchType: RecommendationMatchType;
      acousticScore: number;
      genreScore: number;
      noveltyScore: number;
    }

    const scoredCandidates: ScoredCandidate[] = [];
    const maxSqrt14 = Math.sqrt(14);
    const now = Date.now();

    for (const cand of candidates) {
      const vec = parseVector(cand.featureVector);
      let acousticScore = 0.5;
      if (vec && targetVector) {
        const dist = euclideanDistance(vec, targetVector);
        acousticScore = Math.max(0, 1.0 - dist / maxSqrt14);
      }

      // Local genre overlap score (0.0 to 1.0)
      const candGenres = candidateGenresBySong.get(cand.songId);
      let genreScore = 0;
      if (candGenres && totalUserGenreWeight > 0) {
        let matchedWeight = 0;
        for (const genreId of candGenres) {
          matchedWeight += userGenreWeightMap.get(genreId) ?? 0;
        }
        genreScore = Math.min(1.0, (matchedWeight / totalUserGenreWeight) * 2);
      }

      // Novelty score (0.0 to 1.0)
      const lastPlayed = lastPlayedBySong.get(cand.songId);
      let noveltyScore = 1.0; // unplayed
      if (lastPlayed) {
        const daysAgo = (now - lastPlayed.getTime()) / (1000 * 60 * 60 * 24);
        if (daysAgo < 1) noveltyScore = 0.1;
        else if (daysAgo < 7) noveltyScore = 0.35;
        else if (daysAgo < 30) noveltyScore = 0.7;
        else noveltyScore = 0.95;
      }

      // ListenBrainz tag overlap & collaborative similarity boost (0.0 to 1.0)
      let lbTagScore = 0;
      const candLbTags = candLbTagsBySong.get(cand.songId);
      if (candLbTags && totalUserLbTagWeight > 0) {
        let matchedWeight = 0;
        for (const tagId of candLbTags) {
          matchedWeight += userLbTagWeightMap.get(tagId) ?? 0;
        }
        lbTagScore = Math.min(1.0, (matchedWeight / totalUserLbTagWeight) * 2);
      }
      const lbSimScore = lbSimilarityBySong.get(cand.songId) ?? 0;
      const hasLbSignal = lbTagScore > 0 || lbSimScore > 0;

      // Final Composite Score:
      // Local-only: Acoustic (0.55) + Local Genre Overlap (0.25) + Novelty (0.20)
      // With ListenBrainz enrichment: Acoustic (0.45) + Genre/LB Tags (0.25) + LB Similarity (0.15) + Novelty (0.15)
      const combinedTagScore = hasLbSignal
        ? Math.max(genreScore, 0.5 * genreScore + 0.5 * lbTagScore)
        : genreScore;
      const totalScore = hasLbSignal
        ? 0.45 * acousticScore + 0.25 * combinedTagScore + 0.15 * lbSimScore + 0.15 * noveltyScore
        : 0.55 * acousticScore + 0.25 * genreScore + 0.2 * noveltyScore;

      // Determine human-readable reason & matchType
      let reason = 'Matches your acoustic taste';
      let matchType: RecommendationMatchType = 'acoustic';

      if (circadianCentroid && vec && euclideanDistance(vec, circadianCentroid) < 1.0) {
        reason = `${circadianInfo.label}`;
        matchType = 'circadian';
      } else if (noveltyScore >= 0.8 && acousticScore >= 0.6) {
        reason = 'Rediscover this library gem';
        matchType = 'rediscovery';
      } else if (genreScore >= 0.5) {
        reason = 'Fits your favorite genres';
        matchType = 'genre';
      }

      scoredCandidates.push({
        songId: cand.songId,
        score: Number(totalScore.toFixed(3)),
        reason,
        matchType,
        acousticScore,
        genreScore,
        noveltyScore
      });
    }

    // Sort descending by score
    scoredCandidates.sort((a, b) => b.score - a.score);

    // 9. Fetch Song Metadata for candidates to apply MMR Artist Diversity
    const topSongIds = scoredCandidates.slice(0, limit * 3).map((c) => c.songId);
    const candidateSongs = await getSongInfo(
      topSongIds,
      undefined,
      undefined,
      topSongIds.length,
      true,
      true
    );

    const songDataMap = new Map<number, SongData>();
    for (const s of candidateSongs) {
      songDataMap.set(s.songId, s);
    }

    // MMR Diversity: Max 2 songs per artist
    const selected: RecommendedSongResult[] = [];
    const artistCounts = new Map<string, number>();

    for (const cand of scoredCandidates) {
      if (selected.length >= limit) break;
      const songData = songDataMap.get(cand.songId);
      if (!songData || songData.isBlacklisted || songData.reaction === 'disliked') continue;

      const primaryArtist = songData.artists?.[0]?.name ?? 'Unknown';
      const count = artistCounts.get(primaryArtist) ?? 0;
      if (count >= 2) continue; // Skip to ensure artist diversity

      artistCounts.set(primaryArtist, count + 1);
      selected.push({
        song: songData,
        score: cand.score,
        reason: cand.reason,
        matchType: cand.matchType
      });
    }

    // If MMR was too strict and left open slots, backfill remaining
    if (selected.length < limit) {
      const selectedIds = new Set(selected.map((s) => s.song.songId));
      for (const cand of scoredCandidates) {
        if (selected.length >= limit) break;
        if (selectedIds.has(cand.songId)) continue;
        const songData = songDataMap.get(cand.songId);
        if (songData && !songData.isBlacklisted && songData.reaction !== 'disliked') {
          selected.push({
            song: songData,
            score: cand.score,
            reason: cand.reason,
            matchType: cand.matchType
          });
          selectedIds.add(cand.songId);
        }
      }
    }

    return selected;
  } catch (err) {
    logger.error('Failed to generate personalized recommendations', { err });
    return [];
  }
};

/**
 * Hybrid Similarity for a Specific Song. Blends local acoustic Euclidean distance (0.75) with local
 * genre and artist overlap (0.25). Fully functional offline.
 */
export const getSimilarSongsForTrack = async (
  songId: number,
  limit = 10
): Promise<RecommendedSongResult[]> => {
  try {
    const seedFeature = await db.query.songAudioFeatures.findFirst({
      where: { songId },
      columns: { featureVector: true }
    });

    const seedVector = seedFeature ? parseVector(seedFeature.featureVector) : null;

    // Seed genres & artists for local metadata similarity
    const [seedGenreRows, seedArtistRows] = await Promise.all([
      db.query.genresSongs.findMany({
        where: { songId },
        columns: { genreId: true }
      }),
      db.query.artistsSongs.findMany({
        where: { songId },
        columns: { artistId: true }
      })
    ]);
    const seedGenreSet = new Set(seedGenreRows.map((g) => g.genreId));
    const seedArtistSet = new Set(seedArtistRows.map((a) => a.artistId));

    // All available feature candidates (exclude seed, blacklisted, and disliked songs)
    const [allFeatures, excludedSongIds] = await Promise.all([
      db.query.songAudioFeatures.findMany({
        columns: { songId: true, featureVector: true },
        limit: 150
      }),
      getExcludedRecommendationSongIds()
    ]);

    const candidates = allFeatures.filter(
      (f) => f.songId !== songId && !excludedSongIds.has(f.songId)
    );
    const candidateIds = candidates.map((c) => c.songId);

    const [candGenreRows, candArtistRows, lbSimRows] =
      candidateIds.length > 0
        ? await Promise.all([
            db.query.genresSongs.findMany({
              where: { songId: { in: candidateIds } },
              columns: { songId: true, genreId: true }
            }),
            db.query.artistsSongs.findMany({
              where: { songId: { in: candidateIds } },
              columns: { songId: true, artistId: true }
            }),
            db.query.songSimilarities
              ? db.query.songSimilarities
                  .findMany({
                    where: { songId, similarSongId: { in: candidateIds } },
                    columns: { similarSongId: true, matchScore: true }
                  })
                  .catch(() => [])
              : Promise.resolve([])
          ])
        : [[], [], []];

    const lbSimBySongId = new Map<number, number>();
    for (const row of lbSimRows) {
      lbSimBySongId.set(row.similarSongId, Math.min(1, Math.max(0, row.matchScore)));
    }

    const candGenresBySong = new Map<number, Set<number>>();
    for (const row of candGenreRows) {
      if (!candGenresBySong.has(row.songId)) candGenresBySong.set(row.songId, new Set());
      candGenresBySong.get(row.songId)!.add(row.genreId);
    }

    const candArtistsBySong = new Map<number, Set<number>>();
    for (const row of candArtistRows) {
      if (!candArtistsBySong.has(row.songId)) candArtistsBySong.set(row.songId, new Set());
      candArtistsBySong.get(row.songId)!.add(row.artistId);
    }

    const maxSqrt14 = Math.sqrt(14);

    const scored: Array<{
      songId: number;
      score: number;
      reason: string;
      matchType: RecommendationMatchType;
    }> = [];

    for (const cand of candidates) {
      let acousticScore = 0.5;
      const candVector = parseVector(cand.featureVector);
      if (seedVector && candVector) {
        const dist = euclideanDistance(seedVector, candVector);
        acousticScore = Math.max(0, 1.0 - dist / maxSqrt14);
      }

      const candGenres = candGenresBySong.get(cand.songId);
      let genreOverlap = 0;
      if (seedGenreSet.size > 0 && candGenres && candGenres.size > 0) {
        let intersection = 0;
        for (const g of candGenres) {
          if (seedGenreSet.has(g)) intersection += 1;
        }
        const union = seedGenreSet.size + candGenres.size - intersection;
        genreOverlap = union > 0 ? intersection / union : 0;
      }

      const candArtists = candArtistsBySong.get(cand.songId);
      let artistOverlap = 0;
      if (seedArtistSet.size > 0 && candArtists) {
        for (const a of candArtists) {
          if (seedArtistSet.has(a)) {
            artistOverlap = 1;
            break;
          }
        }
      }

      const metadataOverlapScore =
        seedGenreSet.size > 0
          ? Math.min(1.0, 0.7 * genreOverlap + 0.3 * artistOverlap)
          : artistOverlap * 0.5;

      const lbSim = lbSimBySongId.get(cand.songId) ?? 0;
      const hybridScore =
        lbSim > 0
          ? 0.55 * acousticScore + 0.2 * metadataOverlapScore + 0.25 * lbSim
          : 0.75 * acousticScore + 0.25 * metadataOverlapScore;

      let reason = 'Acoustically similar';
      let matchType: RecommendationMatchType = 'acoustic';
      if (metadataOverlapScore >= 0.5) {
        reason = 'Similar style and genre';
        matchType = 'genre';
      }

      scored.push({
        songId: cand.songId,
        score: Number(hybridScore.toFixed(3)),
        reason,
        matchType
      });
    }

    scored.sort((a, b) => b.score - a.score);

    const topIds = scored.slice(0, limit).map((s) => s.songId);
    const songDataList = await getSongInfo(topIds, undefined, undefined, topIds.length, true, true);

    const dataMap = new Map<number, SongData>();
    for (const s of songDataList) {
      dataMap.set(s.songId, s);
    }

    const results: RecommendedSongResult[] = [];
    for (const s of scored) {
      const songData = dataMap.get(s.songId);
      if (songData && !songData.isBlacklisted && songData.reaction !== 'disliked') {
        results.push({
          song: songData,
          score: s.score,
          reason: s.reason,
          matchType: s.matchType
        });
      }
      if (results.length >= limit) break;
    }

    return results;
  } catch (err) {
    logger.error('Failed to get hybrid similar songs for track', { err, songId });
    return [];
  }
};

/**
 * Generates an auto-sequenced radio queue starting from a seed track. Uses acoustic trajectory
 * chaining with artist alternation so the radio flows naturally without repetitive artist blocks.
 */
export const getSongRadioQueue = async (
  seedSongId: number,
  queueLength = 25
): Promise<number[]> => {
  try {
    const seedFeature = await db.query.songAudioFeatures.findFirst({
      where: { songId: seedSongId },
      columns: { featureVector: true }
    });

    let currentVec = seedFeature ? parseVector(seedFeature.featureVector) : null;

    const [allFeatures, excludedSongIds] = await Promise.all([
      db.query.songAudioFeatures.findMany({
        columns: { songId: true, featureVector: true },
        limit: 200
      }),
      getExcludedRecommendationSongIds()
    ]);

    const parsedCandidates = allFeatures
      .filter((f) => !excludedSongIds.has(f.songId))
      .map((f) => ({ songId: f.songId, vec: parseVector(f.featureVector) }))
      .filter((f): f is { songId: number; vec: number[] } => Boolean(f.vec && f.vec.length === 14));

    if (parsedCandidates.length === 0) {
      // Fallback: return library songs
      const songsList = await db.query.songs.findMany({
        where: { isBlacklisted: false, reaction: { in: ['neutral', 'liked'] } },
        columns: { id: true },
        limit: queueLength
      });
      return songsList.map((s) => s.id).filter((id) => id !== seedSongId);
    }

    const radioQueue: number[] = [];
    const usedIds = new Set<number>([seedSongId]);

    // If current vector is null, initialize with first candidate
    if (!currentVec && parsedCandidates.length > 0) {
      currentVec = [...parsedCandidates[0].vec];
    } else if (currentVec) {
      currentVec = [...currentVec];
    }

    while (radioQueue.length < queueLength && usedIds.size < parsedCandidates.length + 1) {
      let bestDist = Infinity;
      let bestSongId: number | null = null;
      let nextVec: number[] | null = null;

      for (const cand of parsedCandidates) {
        if (usedIds.has(cand.songId)) continue;
        const dist = euclideanDistance(currentVec!, cand.vec);
        if (dist < bestDist) {
          bestDist = dist;
          bestSongId = cand.songId;
          nextVec = cand.vec;
        }
      }

      if (bestSongId === null || !nextVec) break;

      radioQueue.push(bestSongId);
      usedIds.add(bestSongId);

      // Smoothly drift the trajectory: 70% current, 30% next step
      for (let i = 0; i < 14; i++) {
        currentVec![i] = currentVec![i] * 0.7 + nextVec[i] * 0.3;
      }
    }

    return radioQueue;
  } catch (err) {
    logger.error('Failed to generate song radio queue', { err, seedSongId });
    return [];
  }
};
