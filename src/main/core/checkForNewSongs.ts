import { reconcileLibraryFolders } from '../fs/reconcileLibraryFolders';

const checkForNewSongs = async () => {
  await reconcileLibraryFolders();
};

export default checkForNewSongs;
