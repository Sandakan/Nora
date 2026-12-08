import { AppUpdateContext } from '@renderer/contexts/AppUpdateContext';
import { queryClient } from '@renderer/index';
import { settingsQuery } from '@renderer/queries/settings';
import { useMutation } from '@tanstack/react-query';
import { useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Button from '../Button';
import Hyperlink from '../Hyperlink';

const DEFAULT_LB_SERVER_URL = 'https://api.listenbrainz.org';
const LB_TOKEN_SETTINGS_URL = 'https://listenbrainz.org/settings/';

interface ListenBrainzLoginPromptProps {
  initialServerUrl?: string;
}

const ListenBrainzLoginPrompt = ({ initialServerUrl = '' }: ListenBrainzLoginPromptProps) => {
  const { changePromptMenuData } = useContext(AppUpdateContext);
  const { t } = useTranslation();

  const [tokenInput, setTokenInput] = useState('');
  const [serverUrlInput, setServerUrlInput] = useState(
    initialServerUrl === DEFAULT_LB_SERVER_URL ? '' : initialServerUrl
  );
  const [showCustomServer, setShowCustomServer] = useState(
    Boolean(initialServerUrl && initialServerUrl !== DEFAULT_LB_SERVER_URL)
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const { mutate: connectListenBrainz, isPending: isConnecting } = useMutation({
    mutationFn: () =>
      window.api.listenBrainz.connect(
        tokenInput,
        serverUrlInput.trim() ? serverUrlInput.trim() : null
      ),
    onSuccess: (res) => {
      if (res.success) {
        queryClient.invalidateQueries(settingsQuery.all);
        queryClient.invalidateQueries(settingsQuery.listenBrainzSessionStatus);
        changePromptMenuData(false);
      } else {
        setErrorMessage(
          res.error ?? t('settingsPage.listenBrainzConnectFailed', 'Failed to validate token.')
        );
      }
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to connect.');
    }
  });

  const handleSubmit = () => {
    if (!tokenInput.trim() || isConnecting) return;
    setErrorMessage(null);
    connectListenBrainz();
  };

  return (
    <div className="flex flex-col items-center justify-center px-4 py-2">
      <span className="text-font-color-highlight dark:text-dark-font-color-highlight mb-2 text-center text-2xl font-medium">
        {t('settingsPage.connectListenBrainz', 'Connect ListenBrainz')}
      </span>
      <p className="text-font-color-dimmed dark:text-dark-font-color-dimmed mb-6 max-w-md text-center text-sm">
        {t(
          'settingsPage.listenBrainzPromptDescription',
          'Paste your ListenBrainz User Token below. You can find it on your'
        )}{' '}
        <Hyperlink
          label={t('settingsPage.listenBrainzSettingsPage', 'ListenBrainz Settings page')}
          link={LB_TOKEN_SETTINGS_URL}
          linkTitle={t('settingsPage.getListenBrainzToken', 'Get your token from ListenBrainz')}
        />
        .
      </p>

      <input
        type="password"
        name="listenBrainzToken"
        className="bg-background-color-2! text-font-color-black dark:bg-dark-background-color-2! dark:text-font-color-white mb-4 w-full max-w-[440px] min-w-[360px] rounded-2xl border-[transparent] px-6 py-3 text-base outline-hidden"
        placeholder={t(
          'settingsPage.listenBrainzTokenPlaceholder',
          'Paste your ListenBrainz User Token'
        )}
        value={tokenInput}
        onChange={(e) => setTokenInput(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') handleSubmit();
        }}
      />

      {showCustomServer ? (
        <div className="mb-4 flex w-full max-w-[440px] flex-col items-center">
          <input
            type="url"
            name="listenBrainzServerUrl"
            className="bg-background-color-2! text-font-color-black dark:bg-dark-background-color-2! dark:text-font-color-white w-full rounded-2xl border-[transparent] px-6 py-3 text-base outline-hidden"
            placeholder={DEFAULT_LB_SERVER_URL}
            value={serverUrlInput}
            onChange={(e) => setServerUrlInput(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') handleSubmit();
            }}
          />
          <p className="text-font-color-dimmed dark:text-dark-font-color-dimmed mt-2 text-center text-xs">
            {t(
              'settingsPage.listenBrainzCustomServerHint',
              'Leave blank for official ListenBrainz. Metadata and recommendation enrichment require the official server.'
            )}
          </p>
        </div>
      ) : (
        <Button
          label={t('settingsPage.useCustomServer', 'Use custom / self-hosted server')}
          iconName="dns"
          className="mb-4 border-none! bg-transparent! text-xs opacity-80 hover:opacity-100"
          clickHandler={() => setShowCustomServer(true)}
        />
      )}

      {errorMessage && (
        <p className="mb-4 max-w-md text-center text-sm text-red-500">{errorMessage}</p>
      )}

      <div className="mt-2 flex items-center justify-center gap-2">
        <Button
          label={t('common.cancel', 'Cancel')}
          clickHandler={() => changePromptMenuData(false)}
        />
        <Button
          label={
            isConnecting
              ? t('settingsPage.connecting', 'Connecting...')
              : t('settingsPage.connectListenBrainz', 'Connect ListenBrainz')
          }
          iconName="login"
          isDisabled={isConnecting || !tokenInput.trim()}
          pendingAnimationOnDisabled={isConnecting}
          className="bg-background-color-3! text-font-color-black! hover:border-background-color-3 dark:bg-dark-background-color-3! dark:text-font-color-black! dark:hover:border-background-color-3"
          clickHandler={handleSubmit}
        />
      </div>
    </div>
  );
};

export default ListenBrainzLoginPrompt;
