import { Trans, useTranslation } from 'react-i18next';

const ReleaseNotesAppUpdateInfo = (props: { status: AppUpdateStatus }) => {
  const { t } = useTranslation();
  const { status } = props;
  const { state, downloadProgress } = status;

  if (state === 'CHECKING') {
    return (
      <>
        <br />
        <span className="text-font-color-dimmed dark:text-dark-font-color-dimmed text-sm">
          {t('common.checkingForUpdates')}
        </span>
      </>
    );
  }

  if (state === 'LATEST') {
    return (
      <>
        <br />
        <span className="text-font-color-highlight dark:text-dark-font-color-highlight text-sm">
          {t('releaseNotesPrompt.latestVersion')}
        </span>
      </>
    );
  }

  if (state === 'OLD') {
    return (
      <Trans
        i18nKey="releaseNotesPrompt.oldVersion"
        components={{
          br: <br />,
          span: <span className="text-font-color-crimson text-sm" />,
          Hyperlink: (
            <button
              type="button"
              className="font-base text-font-color-highlight-2 dark:text-dark-font-color-highlight-2 cursor-pointer text-sm underline"
              onClick={() => {
                void window.api.appUpdates.downloadUpdate();
              }}
            >
              {t('common.updateNow', 'Update now')}
            </button>
          )
        }}
      />
    );
  }

  if (state === 'DOWNLOADING') {
    const progress = typeof downloadProgress === 'number' ? downloadProgress : 0;
    return (
      <>
        <br />
        <span className="text-font-color-highlight dark:text-dark-font-color-highlight text-sm">
          {t('releaseNotesPrompt.downloadingUpdate', {
            defaultValue: 'Downloading update... ({{progress}}%)',
            progress
          })}
        </span>
      </>
    );
  }

  if (state === 'DOWNLOADED') {
    return (
      <>
        <br />
        <span className="text-font-color-highlight dark:text-dark-font-color-highlight text-sm">
          {t('releaseNotesPrompt.updateReadyToInstall', {
            defaultValue: 'Update downloaded and ready to install.'
          })}
        </span>{' '}
        <button
          type="button"
          className="font-base text-font-color-highlight-2 dark:text-dark-font-color-highlight-2 cursor-pointer text-sm underline"
          onClick={() => {
            void window.api.appUpdates.quitAndInstallUpdate();
          }}
        >
          {t('common.restartAndInstall', 'Restart & Install')}
        </button>
      </>
    );
  }

  if (state === 'ERROR') {
    return (
      <Trans
        i18nKey="releaseNotesPrompt.versionCheckError"
        components={{
          br: <br />,
          div: <div />,
          span: <span className="text-font-color-crimson text-sm" />
        }}
      />
    );
  }

  if (state === 'NO_NETWORK_CONNECTION') {
    return (
      <Trans
        i18nKey="releaseNotesPrompt.versionCheckNetworkError"
        components={{
          br: <br />,
          div: <div />,
          span: <span className="text-font-color-crimson text-sm" />
        }}
      />
    );
  }

  return null;
};

export default ReleaseNotesAppUpdateInfo;
