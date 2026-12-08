import { store } from '@renderer/store/store';
import { useSelector } from '@tanstack/react-store';

import ErrorBoundary from '../ErrorBoundary';
import CurrentlyPlayingSongInfoContainer from './CurrentlyPlayingSongInfoContainer';
import OtherSongControlsContainer from './OtherSongControlsContainer';
import SongControlsAndSeekbarContainer from './SongControlsAndSeekbarContainer';

const SongControlsContainer = () => {
  const bodyBackgroundImage = useSelector(store, (state) => state.bodyBackgroundImage);

  return (
    <footer
      className={`song-controls-container text-font-color-black dark:text-font-color-white relative bottom-0 z-20 grid h-[6rem] w-full grid-cols-[minmax(0,1fr)_clamp(20rem,40%,40rem)_minmax(0,1fr)] justify-between gap-4 overflow-hidden rounded-tl-md rounded-tr-md shadow-[0px_-10px_25px_7px_rgba(0,0,0,0.1)] sm:gap-2 ${
        bodyBackgroundImage
          ? 'bg-background-color-1/70 dark:bg-dark-background-color-1/70 backdrop-blur-md'
          : 'bg-background-color-1 dark:bg-dark-background-color-1'
      }`}
    >
      <ErrorBoundary>
        <>
          <CurrentlyPlayingSongInfoContainer />
          <SongControlsAndSeekbarContainer />
          <OtherSongControlsContainer />
        </>
      </ErrorBoundary>
    </footer>
  );
};

SongControlsContainer.displayName = 'SongControlsContainer';
export default SongControlsContainer;
