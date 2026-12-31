import { normalizeGenres } from '@common/normalizeGenres';
import { linkArtworksToGenre } from '@main/db/queries/artworks';
import { createGenre, getGenreWithTitle, linkSongToGenre } from '@main/db/queries/genres';
import type { genres } from '@main/db/schema';

const manageGenresOfParsedSong = async (
  data: { songId: number; artworkId: number; songGenres: string[] },
  trx: DBTransaction
) => {
  const newGenres: (typeof genres.$inferSelect)[] = [];
  const relevantGenres: (typeof genres.$inferSelect)[] = [];
  const { songId, artworkId } = data;
  const songGenres = normalizeGenres(data.songGenres);
  const linkedGenreIds = new Set<number>();

  for (const songGenreName of songGenres) {
    const availableGenre = await getGenreWithTitle(songGenreName, trx);

    if (availableGenre) {
      if (!linkedGenreIds.has(availableGenre.id)) {
        linkedGenreIds.add(availableGenre.id);
        await linkSongToGenre(availableGenre.id, songId, trx);
        relevantGenres.push(availableGenre);
      }
    } else {
      const genre = await createGenre({ name: songGenreName }, trx);

      await linkArtworksToGenre([{ artworkId, genreId: genre.id }], trx);
      await linkSongToGenre(genre.id, songId, trx);

      linkedGenreIds.add(genre.id);
      relevantGenres.push(genre);
      newGenres.push(genre);
    }
  }
  return { newGenres, relevantGenres };
};

export default manageGenresOfParsedSong;
