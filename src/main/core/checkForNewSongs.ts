import { reconcileLibraryFolders } from '../fs/reconcileLibraryFolders';

const checkForNewSongs = async (forceRetryUnparsable = true) => {
  await reconcileLibraryFolders({ forceRetryUnparsable });
};

export default checkForNewSongs;
