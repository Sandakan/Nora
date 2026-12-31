import { useUiPreferences } from '@renderer/hooks/useSettings';
import { queryClient } from '@renderer/index';
import { settingsQuery } from '@renderer/queries/settings';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import i18n from '../../../i18n';
import Button from '../../Button';
import Checkbox from '../../Checkbox';
import Dropdown, { type DropdownOption } from '../../Dropdown';
import CollapsibleSection from "./CollapsibleSection";

const automaticallySaveLyricsOptions: DropdownOption<AutomaticallySaveLyricsTypes>[] = [
  {
    label: i18n.t('settingsPage.doNotSaveLyricsAutomatically'),
    value: 'NONE'
  },
  { label: i18n.t('settingsPage.syncedLyricsOnly'), value: 'SYNCED' },
  {
    label: i18n.t('settingsPage.saveEitherLyrics'),
    value: 'SYNCED_OR_UN_SYNCED'
  }
];

const LyricsSettings = () => {
  const { data: userSettings } = useQuery(settingsQuery.all);
  const { preferences, setPreference } = useUiPreferences();

  const { t } = useTranslation();

  const { mutate: updateSaveLyricsInLrcFilesForSupportedSongs } = useMutation({
    mutationFn: (enableSave: boolean) =>
      window.api.settings.updateSaveLyricsInLrcFilesForSupportedSongs(enableSave),
    onSettled: () => {
      queryClient.invalidateQueries(settingsQuery.all);
    }
  });

  const { mutate: updateCustomLrcFilesSaveLocation } = useMutation({
    mutationFn: (location: string) =>
      window.api.settings.updateCustomLrcFilesSaveLocation(location),
    onSettled: () => {
      queryClient.invalidateQueries(settingsQuery.all);
    }
  });

  const { lyricsAutomaticallySaveState, autoTranslateLyrics, autoConvertLyrics } = preferences;

  return (
    <li
      className="main-container audio-playback-settings-container mb-4"
      id="audio-playback-settings-container"
    >
    <CollapsibleSection
      defaultOpen={false}
      title={
      <div className="title-container text-font-color-highlight dark:text-dark-font-color-highlight flex items-center text-2xl font-medium">
        <span className="material-icons-round-outlined mr-2">notes</span>
        {t('settingsPage.lyrics')}
      </div>
      }
    >
      <ul className="marker:bg-font-color-highlight dark:marker:bg-dark-font-color-highlight list-disc pl-6">
        <li className="save-lyrics-automatically mb-4">
          <div className="description">{t('settingsPage.saveLyricsAutomaticallyDescription')}</div>
          <div className="mt-4 flex flex-row items-center">
            <Dropdown
              name="lyricsAutomaticallySaveState"
              value={lyricsAutomaticallySaveState}
              options={automaticallySaveLyricsOptions}
              className="w-64"
              onChange={(e) => {
                const val = e.currentTarget.value as AutomaticallySaveLyricsTypes;
                setPreference('lyricsAutomaticallySaveState', val);
              }}
            />
            <span
              className="material-icons-round-outlined text-font-color-highlight dark:text-dark-font-color-highlight ml-4 cursor-pointer text-2xl"
              title={t('settingsPage.saveLyricsAutomaticallyInfo')}
            >
              help
            </span>
          </div>
        </li>

        <li className="secondary-container always-save-lrc-files mb-4">
          <div className="description">{t('settingsPage.saveLyricsInLrcFilesDescription')}</div>
          <Checkbox
            id="saveLyricsInLrcFilesForSupportedSongs"
            isChecked={
              userSettings !== undefined && userSettings.saveLyricsInLrcFilesForSupportedSongs
            }
            checkedStateUpdateFunction={(state) =>
              updateSaveLyricsInLrcFilesForSupportedSongs(state)
            }
            labelContent={t('settingsPage.saveLyricsInLrcFiles')}
          />
        </li>

        <li className="lrc-files-custom-save-location mb-4">
          <div className="description">
            {t('settingsPage.lrcFileCustomSaveLocationDescription')}
          </div>
          <div className="mt-4 flex flex-row items-center">
            <Button
              label={t('settingsPage.setCustomLocation')}
              iconName="location_on"
              iconClassName="material-icons-round-outlined"
              clickHandler={() =>
                window.api.settingsHelpers
                  .getFolderLocation()
                  .then((folderPath) => updateCustomLrcFilesSaveLocation(folderPath))
                  .catch((err) => console.warn(err))
              }
            />
            <span className="text-sm">
              {userSettings?.customLrcFilesSaveLocation && (
                <>
                  <span>{t('settingsPage.selectedCustomLocation')}: </span>
                  <span className="text-font-color-highlight dark:text-dark-font-color-highlight mr-4">
                    {userSettings.customLrcFilesSaveLocation}
                  </span>
                </>
              )}
            </span>
          </div>
        </li>

        <li className="secondary-container auto-translate-lyrics mb-4">
          <div className="description">{t('settingsPage.autoTranslateLyricsDescription')}</div>
          <Checkbox
            id="autoTranslateLyrics"
            isChecked={autoTranslateLyrics}
            checkedStateUpdateFunction={(state) => {
              setPreference('autoTranslateLyrics', state);
            }}
            labelContent={t('settingsPage.autoTranslateLyrics')}
          />
        </li>

        <li className="secondary-container auto-convert-lyrics mb-4">
          <div className="description">{t('settingsPage.autoConvertLyricsDescription')}</div>
          <Checkbox
            id="autoConvertLyrics"
            isChecked={autoConvertLyrics}
            checkedStateUpdateFunction={(state) => {
              setPreference('autoConvertLyrics', state);
            }}
            labelContent={t('settingsPage.autoConvertLyrics')}
          />
        </li>
      </ul>
    </CollapsibleSection>
    </li>
  );
};

export default LyricsSettings;
