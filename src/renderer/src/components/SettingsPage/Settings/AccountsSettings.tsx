import { AppUpdateContext } from '@renderer/contexts/AppUpdateContext';
import { queryClient } from '@renderer/index';
import { settingsQuery } from '@renderer/queries/settings';
import { useMutation, useQuery } from '@tanstack/react-query';
import { lazy, useContext } from 'react';
import { useTranslation } from 'react-i18next';

import Button from '../../Button';
import Checkbox from '../../Checkbox';

import CollapsibleSection from "./CollapsibleSection";
const ListenBrainzLoginPrompt = lazy(() => import('../../ListenBrainz/ListenBrainzLoginPrompt'));

const ListenBrainzLogo = ({ isConnected }: { isConnected: boolean }) => (
  <svg
    viewBox="0 0 64 64"
    aria-label="ListenBrainz"
    className={`mr-4 h-16 w-16 shrink-0 rounded-md transition-[filter] ${
      !isConnected ? 'brightness-90 grayscale' : ''
    }`}
  >
    <rect width="64" height="64" rx="10" fill="#353070" />
    <polygon points="32,10 13,21 13,43 32,54" fill="#353070" stroke="#ffffff" strokeWidth="2.2" />
    <polygon points="32,10 51,21 51,43 32,54" fill="#EB743B" stroke="#ffffff" strokeWidth="2.2" />
    <line x1="32" y1="10" x2="32" y2="54" stroke="#ffffff" strokeWidth="2.2" />
  </svg>
);

const AccountsSettings = () => {
  const { changePromptMenuData } = useContext(AppUpdateContext);
  const { data: userSettings } = useQuery(settingsQuery.all);
  const { data: lbStatus } = useQuery(settingsQuery.listenBrainzSessionStatus);
  const { t } = useTranslation();

  const isConnected = lbStatus?.isConnected ?? false;

  const { mutate: updateDiscordRpcState } = useMutation({
    mutationFn: (enableDiscordRpc: boolean) =>
      window.api.settings.updateDiscordRpcState(enableDiscordRpc),
    onSettled: () => {
      queryClient.invalidateQueries(settingsQuery.all);
    }
  });

  const { mutate: saveListenBrainzSettings } = useMutation({
    mutationFn: (update: UserSettingsUpdate) => window.api.settings.saveUserSettings(update),
    onSettled: () => {
      queryClient.invalidateQueries(settingsQuery.all);
    }
  });

  const { mutate: disconnectListenBrainz, isPending: isDisconnecting } = useMutation({
    mutationFn: () => window.api.listenBrainz.disconnect(),
    onSettled: () => {
      queryClient.invalidateQueries(settingsQuery.all);
      queryClient.invalidateQueries(settingsQuery.listenBrainzSessionStatus);
    }
  });

  const openLoginPrompt = () => {
    changePromptMenuData(
      true,
      <ListenBrainzLoginPrompt initialServerUrl={lbStatus?.serverUrl} />,
      'listenbrainz-login-prompt'
    );
  };

  return (
    <li
      className="main-container startup-settings-container mb-4"
      id="accounts-settings-container"
    >
    <CollapsibleSection
      defaultOpen={false}
      title={
      <div className="title-container text-font-color-highlight dark:text-dark-font-color-highlight flex items-center text-2xl font-medium">
        <span className="material-icons-round-outlined mr-2">account_circle</span>
        {t('settingsPage.accounts')}
      </div>
      }
    >
      <ul className="marker:bg-background-color-3 dark:marker:bg-background-color-3 list-disc pl-6">
        <li className="discord-rpc-integration mb-4">
          <div className="description">{t('settingsPage.enableDiscordRpcDescription')}</div>
          <Checkbox
            id="enableDiscordRpc"
            isChecked={userSettings?.enableDiscordRPC ?? false}
            checkedStateUpdateFunction={(state) => updateDiscordRpcState(state)}
            labelContent={t('settingsPage.enableDiscordRpc')}
          />
        </li>

        <li className="listenbrainz-integration mb-4">
          <div className="description">
            {t('settingsPage.integrateListenBrainz', 'Integrate ListenBrainz with Nora')}
          </div>
          <div className="flex p-4 pb-0">
            <ListenBrainzLogo isConnected={isConnected} />
            <div className="grow-0">
              <p
                className={`flex flex-wrap items-center gap-1.5 font-semibold uppercase ${
                  isConnected ? 'text-green-500' : 'text-red-500'
                }`}
              >
                <span>
                  {isConnected
                    ? t('settingsPage.listenBrainzConnected', 'ListenBrainz Connected')
                    : t('settingsPage.listenBrainzNotConnected', 'ListenBrainz Not Connected')}
                </span>
                {isConnected && (lbStatus?.username || userSettings?.listenBrainzUsername) && (
                  <span>
                    ({t('settingsPage.loggedInAs', 'Logged in as')}{' '}
                    {lbStatus?.username ?? userSettings?.listenBrainzUsername}
                    {lbStatus && !lbStatus.isOfficialServer ? ` • ${lbStatus.serverUrl}` : ''})
                  </span>
                )}
              </p>
              <ul className="list-inside list-disc text-sm">
                <li>
                  {t(
                    'settingsPage.listenBrainzFeature1',
                    'Scrobble your listening history automatically (with offline queue support).'
                  )}
                </li>
                <li>
                  {t(
                    'settingsPage.listenBrainzFeature2',
                    'Share your Now Playing track status in real time.'
                  )}
                </li>
                <li>
                  {t(
                    'settingsPage.listenBrainzFeature3',
                    'Sync loved tracks and enrich Artist, Album, and Song pages with tags, stats, and similarities.'
                  )}
                </li>
                <li>
                  {t(
                    'settingsPage.listenBrainzFeature4',
                    'Supports official ListenBrainz and compatible self-hosted servers.'
                  )}
                </li>
              </ul>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button
                  label={
                    isConnected
                      ? t('settingsPage.authenticateAgain', 'Authenticate Again')
                      : t('settingsPage.connectListenBrainz', 'Connect ListenBrainz')
                  }
                  iconName="login"
                  clickHandler={openLoginPrompt}
                />
                {isConnected && (
                  <Button
                    label={t('settingsPage.disconnect', 'Disconnect')}
                    iconName="logout"
                    isDisabled={isDisconnecting}
                    clickHandler={() => disconnectListenBrainz()}
                  />
                )}
              </div>
            </div>
          </div>

          <ul className="marker:bg-background-color-3 dark:marker:bg-background-color-3 mt-4 list-disc pl-8">
            <li
              className={`listenbrainz-integration mb-4 transition-opacity ${
                !isConnected && 'cursor-not-allowed opacity-50'
              }`}
            >
              <div className="description">
                {t(
                  'settingsPage.scrobblingDescription',
                  'Submit tracks you listen to past 50% (or 4 minutes) to ListenBrainz.'
                )}
              </div>
              <Checkbox
                id="sendSongScrobblingDataToListenBrainz"
                isChecked={!!userSettings?.sendSongScrobblingDataToListenBrainz}
                checkedStateUpdateFunction={(state) =>
                  saveListenBrainzSettings({ sendSongScrobblingDataToListenBrainz: state })
                }
                labelContent={t(
                  'settingsPage.sendListensToListenBrainz',
                  'Enable ListenBrainz scrobbling'
                )}
                isDisabled={!isConnected}
              />
            </li>

            <li
              className={`listenbrainz-integration mb-4 transition-opacity ${
                !isConnected && 'cursor-not-allowed opacity-50'
              }`}
            >
              <div className="description">
                {t(
                  'settingsPage.sendFavoritesToListenBrainzDescription',
                  'Sync your liked and unliked songs as ListenBrainz recording feedback.'
                )}
              </div>
              <Checkbox
                id="sendSongFavoritesDataToListenBrainz"
                isChecked={!!userSettings?.sendSongFavoritesDataToListenBrainz}
                checkedStateUpdateFunction={(state) =>
                  saveListenBrainzSettings({ sendSongFavoritesDataToListenBrainz: state })
                }
                labelContent={t(
                  'settingsPage.sendFavoritesToListenBrainz',
                  'Send favorite songs to ListenBrainz'
                )}
                isDisabled={!isConnected}
              />
            </li>

            <li
              className={`listenbrainz-integration mb-4 transition-opacity ${
                !isConnected && 'cursor-not-allowed opacity-50'
              }`}
            >
              <div className="description">
                {t(
                  'settingsPage.sendNowPlayingToListenBrainzDescription',
                  'Share the currently playing song as Now Playing on ListenBrainz.'
                )}
              </div>
              <Checkbox
                id="sendNowPlayingSongDataToListenBrainz"
                isChecked={!!userSettings?.sendNowPlayingSongDataToListenBrainz}
                checkedStateUpdateFunction={(state) =>
                  saveListenBrainzSettings({ sendNowPlayingSongDataToListenBrainz: state })
                }
                labelContent={t(
                  'settingsPage.sendNowPlayingToListenBrainz',
                  'Send Now Playing status to ListenBrainz'
                )}
                isDisabled={!isConnected}
              />
            </li>
          </ul>
        </li>
      </ul>
    </CollapsibleSection>
    </li>
  );
};

export default AccountsSettings;
