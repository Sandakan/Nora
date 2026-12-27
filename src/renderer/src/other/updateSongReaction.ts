const updateSongReaction = async (
  songId: number,
  currentReaction: SongReaction,
  targetReaction: SongReaction,
  onlyChangeCurrentSongData = false
): Promise<SongReaction | undefined> => {
  if (currentReaction !== targetReaction && !onlyChangeCurrentSongData) {
    const res = await window.api.playerControls.setSongReaction([songId], targetReaction);
    if (res && res.liked.length + res.disliked.length + res.neutral.length > 0) {
      return targetReaction;
    }
    return undefined;
  }

  return targetReaction;
};

export default updateSongReaction;
