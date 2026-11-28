import { store } from '@renderer/store/store';
import { useStore } from '@tanstack/react-store';
import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import rawChangelog from '../../../../../CHANGELOG.md?raw';
import { version, releaseNotes as currentReleaseNotes, urls } from '../../../../../package.json';
import { AppUpdateContext } from '../../contexts/AppUpdateContext';
import useNetworkConnectivity from '../../hooks/useNetworkConnectivity';
import isLatestVersion from '../../utils/isLatestVersion';
import storage from '../../utils/localStorage';
import { parseChangelog } from '../../utils/parseChangelog';
import Checkbox from '../Checkbox';
import Img from '../Img';
import { parseMarkdownLinks } from './parseReleaseNoteText';
import ReleaseNotesAppUpdateInfo from './ReleaseNotesAppUpdateInfo';
import Version from './Version';

const ReleaseNotesPrompt = () => {
  const appUpdatesState = useStore(store, (state) => state.appUpdatesState);
  const preferences = useStore(store, (state) => state.localStorage.preferences);
  const { updateAppUpdatesState } = useContext(AppUpdateContext);
  const { t } = useTranslation();

  const { isOnline } = useNetworkConnectivity();
  const [releaseNotes, setReleaseNotes] = useState<Changelog>(() => parseChangelog(rawChangelog));

  const latestUpdatedInfo = useMemo(() => {
    const sortedReleaseNotes = releaseNotes.versions.sort((versionA, versionB) => {
      const dateNowOfA = new Date(versionA.releaseDate).getTime();
      const dateNowOfB = new Date(versionB.releaseDate).getTime();

      if (dateNowOfA === dateNowOfB) return 0;
      if (dateNowOfA > dateNowOfB) return -1;
      return 1;
    });

    const latestVersion = sortedReleaseNotes[0];

    // ! / / / / TO BE DEPRECATED CODE / / /
    // TODO: Will be deprectated in the next major release
    /** @deprecated */
    if (releaseNotes.latestVersion) {
      latestVersion.artwork ||= releaseNotes.latestVersion.artwork;
      latestVersion.importantNotes ??= releaseNotes.latestVersion.importantNotes;
    }
    //! / / / / /

    return latestVersion;
  }, [releaseNotes.latestVersion, releaseNotes.versions]);

  const noNewUpdateInform = useMemo(
    () => preferences?.noUpdateNotificationForNewUpdate === latestUpdatedInfo.version,
    [latestUpdatedInfo.version, preferences?.noUpdateNotificationForNewUpdate]
  );

  const updateNoNewUpdateInform = useCallback(
    (state: boolean) => {
      const result = state ? latestUpdatedInfo.version : version;
      storage.preferences.setPreferences('noUpdateNotificationForNewUpdate', result);
    },
    [latestUpdatedInfo.version]
  );

  useEffect(() => {
    if (isOnline) {
      updateAppUpdatesState('CHECKING');

      fetch(currentReleaseNotes.md)
        .then((res) => {
          if (res.status === 200) return res.text();
          throw new Error('response status is not 200');
        })
        .then((resText) => {
          const parsed = parseChangelog(resText);
          console.log('fetched release notes from the server.', parsed);
          setReleaseNotes(parsed);
        })
        .catch((err) => {
          updateAppUpdatesState('ERROR');
          console.error(err);
        });
    } else updateAppUpdatesState('NO_NETWORK_CONNECTION');
  }, [isOnline, updateAppUpdatesState]);

  const isAppLatestVersion = useMemo(
    () => isLatestVersion(latestUpdatedInfo.version, version),
    [latestUpdatedInfo.version]
  );

  useEffect(() => {
    if (isOnline) updateAppUpdatesState(isAppLatestVersion ? 'LATEST' : 'OLD');
  }, [isAppLatestVersion, isOnline, updateAppUpdatesState]);

  const appVersionComponents = useMemo(
    () =>
      releaseNotes.versions.map((version) => (
        <Version
          key={version.version}
          version={version.version}
          releaseDate={version.releaseDate}
          notes={version.notes}
          isLatest={latestUpdatedInfo.version === version.version}
        />
      )),
    [latestUpdatedInfo.version, releaseNotes.versions]
  );

  const latestVersionImportantNotes = useMemo(() => {
    if (latestUpdatedInfo.importantNotes) {
      const notes = latestUpdatedInfo.importantNotes.map((note, index) => {
        return (
          <li
            key={`important note ${index + 1}`}
            className="latest-version-important-note mb-2 max-w-[90%] font-medium"
          >
            {parseMarkdownLinks(note)}
          </li>
        );
      });

      return (
        <ul className="marker:text-font-color-highlight dark:marker:text-dark-font-color-highlight mt-8 mb-12 flex list-disc flex-col justify-center px-8">
          {notes}
        </ul>
      );
    }
    return undefined;
  }, [latestUpdatedInfo.importantNotes]);

  return (
    <>
      <div className="h-full w-full">
        {releaseNotes && (
          <>
            <h2 className="title-container mb-2 text-center text-3xl font-medium">
              {t('releaseNotesPrompt.changelog')}
              <ReleaseNotesAppUpdateInfo state={appUpdatesState} />
            </h2>
            {isOnline && !isAppLatestVersion && (
              <div className="mb-2 grid place-items-center">
                <Checkbox
                  id="noNewUpdateInformCheckbox"
                  className="text-sm"
                  isChecked={noNewUpdateInform}
                  labelContent={t('releaseNotesPrompt.doNotRemindThisVersionUpdate')}
                  checkedStateUpdateFunction={(state) => updateNoNewUpdateInform(state)}
                />
              </div>
            )}
            {isOnline && latestUpdatedInfo.artwork && (
              <div className="version-artwork-container mb-4 p-4 empty:mb-0 empty:p-0">
                <Img
                  src={`${urls.raw_repository_url}master${latestUpdatedInfo.artwork}`}
                  fallbackSrc={latestUpdatedInfo.artwork}
                  className="mx-auto rounded-lg"
                  alt=""
                />
              </div>
            )}
            {latestVersionImportantNotes}
            {appVersionComponents}
          </>
        )}
      </div>
    </>
  );
};

export default ReleaseNotesPrompt;
