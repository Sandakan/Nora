import { store } from '@renderer/store/store';
import { useStore } from '@tanstack/react-store';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import rawChangelog from '../../../../../CHANGELOG.md?raw';
import { version, releaseNotes as currentReleaseNotes, urls } from '../../../../../package.json';
import useNetworkConnectivity from '../../hooks/useNetworkConnectivity';
import storage from '../../utils/localStorage';
import { parseChangelog } from '../../utils/parseChangelog';
import Checkbox from '../Checkbox';
import Img from '../Img';
import { parseMarkdownLinks } from './parseReleaseNoteText';
import ReleaseNotesAppUpdateInfo from './ReleaseNotesAppUpdateInfo';
import Version from './Version';

const ReleaseNotesPrompt = () => {
  const appUpdateInfo = useStore(store, (state) => state.appUpdateInfo);
  const preferences = useStore(store, (state) => state.localStorage.preferences);
  const { t } = useTranslation();

  const { isOnline } = useNetworkConnectivity();
  const [releaseNotes, setReleaseNotes] = useState<Changelog>(() => parseChangelog(rawChangelog));

  const latestUpdatedInfo = useMemo(() => {
    const sortedReleaseNotes = [...releaseNotes.versions].sort((versionA, versionB) => {
      const dateNowOfA = new Date(versionA.releaseDate).getTime();
      const dateNowOfB = new Date(versionB.releaseDate).getTime();

      if (Number.isNaN(dateNowOfA) && Number.isNaN(dateNowOfB)) return 0;
      if (Number.isNaN(dateNowOfA)) return 1;
      if (Number.isNaN(dateNowOfB)) return -1;
      if (dateNowOfA === dateNowOfB) return 0;
      if (dateNowOfA > dateNowOfB) return -1;
      return 1;
    });

    const latestVersion = sortedReleaseNotes[0];

    if (latestVersion && releaseNotes.latestVersion) {
      latestVersion.artwork ||= releaseNotes.latestVersion.artwork;
      latestVersion.importantNotes ??= releaseNotes.latestVersion.importantNotes;
    }

    return latestVersion;
  }, [releaseNotes.latestVersion, releaseNotes.versions]);

  const targetUpdateVersion = appUpdateInfo.latestVersion;

  const noNewUpdateInform = useMemo(
    () =>
      Boolean(
        targetUpdateVersion && preferences?.noUpdateNotificationForNewUpdate === targetUpdateVersion
      ),
    [targetUpdateVersion, preferences?.noUpdateNotificationForNewUpdate]
  );

  const updateNoNewUpdateInform = useCallback(
    (state: boolean) => {
      if (!targetUpdateVersion) return;
      const result = state ? targetUpdateVersion : version;
      storage.preferences.setPreferences('noUpdateNotificationForNewUpdate', result);
    },
    [targetUpdateVersion]
  );

  useEffect(() => {
    if (!isOnline) return;

    const currentState = store.state.appUpdateInfo.state;
    if (currentState === 'UNKNOWN' || currentState === 'ERROR') {
      void window.api.appUpdates.checkForUpdates({ isManual: false });
    }

    fetch(currentReleaseNotes.md)
      .then((res) => {
        if (res.status === 200) return res.text();
        throw new Error('response status is not 200');
      })
      .then((resText) => {
        const parsed = parseChangelog(resText);
        if (parsed.versions.length > 0) {
          setReleaseNotes(parsed);
        }
        return undefined;
      })
      .catch((err) => {
        console.error('Failed to fetch remote changelog:', err);
      });
  }, [isOnline]);

  const appVersionComponents = useMemo(
    () =>
      releaseNotes.versions.map((ver) => (
        <Version
          key={ver.version}
          version={ver.version}
          releaseDate={ver.releaseDate}
          notes={ver.notes}
          isLatest={latestUpdatedInfo?.version === ver.version}
        />
      )),
    [latestUpdatedInfo?.version, releaseNotes.versions]
  );

  const latestVersionImportantNotes = useMemo(() => {
    if (latestUpdatedInfo?.importantNotes) {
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
  }, [latestUpdatedInfo?.importantNotes]);

  return (
    <div className="h-full w-full">
      {releaseNotes && (
        <>
          <h2 className="title-container mb-2 text-center text-3xl font-medium">
            {t('releaseNotesPrompt.changelog')}
            <ReleaseNotesAppUpdateInfo status={appUpdateInfo} />
          </h2>
          {isOnline && appUpdateInfo.state === 'OLD' && targetUpdateVersion && (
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
          {isOnline && latestUpdatedInfo?.artwork && (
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
  );
};

export default ReleaseNotesPrompt;
