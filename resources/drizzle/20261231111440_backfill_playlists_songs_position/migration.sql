-- Backfill sequential 0..N-1 positions for existing playlist song entries
WITH ranked AS (
  SELECT
    playlist_id,
    song_id,
    (ROW_NUMBER() OVER (
      PARTITION BY playlist_id
      ORDER BY created_at ASC, song_id ASC
    ) - 1)::integer AS new_position
  FROM playlists_songs
)
UPDATE playlists_songs ps
SET position = ranked.new_position
FROM ranked
WHERE ps.playlist_id = ranked.playlist_id
  AND ps.song_id = ranked.song_id;