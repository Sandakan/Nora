import { store } from '@renderer/store/store';
import { useSelector } from '@tanstack/react-store';
import { lazy, useContext } from 'react';
import { useTranslation } from 'react-i18next';

import { AppUpdateContext } from '../../../contexts/AppUpdateContext';
import Button from '../../Button';

const ReleaseNotesPrompt = lazy(() => import('../../ReleaseNotesPrompt/ReleaseNotesPrompt'));

const NewUpdateIndicator = () => {
  const appUpdateInfo = useSelector(store, (state) => state.appUpdateInfo);
  const { state: appUpdatesState, downloadProgress } = appUpdateInfo;

  const { changePromptMenuData } = useContext(AppUpdateContext);
  const { t } = useTranslation();

  const iconName =
    appUpdatesState === 'OLD'
      ? 'download'
      : appUpdatesState === 'DOWNLOADING'
        ? 'downloading'
        : appUpdatesState === 'DOWNLOADED'
          ? 'restart_alt'
          : appUpdatesState === 'LATEST'
            ? 'download_done'
            : appUpdatesState === 'CHECKING'
              ? 'sync'
              : 'warning';

  const tooltipLabel =
    appUpdatesState === 'OLD'
      ? t('common.newUpdateAvailable')
      : appUpdatesState === 'DOWNLOADING'
        ? t('releaseNotesPrompt.downloadingUpdate', {
            defaultValue: 'Downloading update... ({{progress}}%)',
            progress: typeof downloadProgress === 'number' ? downloadProgress : 0
          })
        : appUpdatesState === 'DOWNLOADED'
          ? t('common.restartAndInstall', 'Restart & Install')
          : appUpdatesState === 'CHECKING'
            ? t('common.checkingForUpdates')
            : appUpdatesState === 'ERROR'
              ? t('common.updateCheckError')
              : appUpdatesState === 'NO_NETWORK_CONNECTION'
                ? t('common.updateCheckErrorNoInternet')
                : t('releaseNotesPrompt.latestVersion');

  return (
    <>
      {!(appUpdatesState === 'UNKNOWN') && (
        <Button
          className={`new-update-indicator bg-background-color-2 hover:text-font-color-highlight dark:bg-dark-background-color-2 dark:hover:text-dark-font-color-highlight !mr-1 flex cursor-pointer items-center justify-center rounded-md !border-0 !px-3 !py-1 text-center outline-offset-1 transition-[background] focus-visible:!outline ${
            appUpdatesState === 'LATEST' && 'hidden'
          }`}
          iconClassName="material-icons-round-outlined"
          iconName={iconName}
          tooltipLabel={tooltipLabel}
          clickHandler={() => {
            if (appUpdatesState === 'DOWNLOADED') {
              void window.api.appUpdates.quitAndInstallUpdate();
            } else {
              changePromptMenuData(true, <ReleaseNotesPrompt />, 'release-notes px-8 py-4');
            }
          }}
          isDisabled={appUpdatesState === 'LATEST'}
        />
      )}
    </>
  );
};

export default NewUpdateIndicator;
