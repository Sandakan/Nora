import { useUiPreferences } from '@renderer/hooks/useSettings';
import { useTranslation } from 'react-i18next';

import Checkbox from '../../Checkbox';
import Dropdown, { type DropdownOption } from '../../Dropdown';

const PARSING_WORKER_OPTIONS: DropdownOption<string>[] = [
  { label: 'Auto (Balanced)', value: '0' },
  { label: '1 (Low RAM)', value: '1' },
  { label: '2', value: '2' },
  { label: '4', value: '4' },
  { label: '6', value: '6' },
  { label: '8', value: '8' }
];

const PerformanceSettings = () => {
  const { preferences, setPreference } = useUiPreferences();

  const { t } = useTranslation();

  return (
    <li
      className="main-container performance-settings-container mb-16"
      id="performance-settings-container"
    >
      <div className="title-container text-font-color-highlight dark:text-dark-font-color-highlight mt-1 mb-4 flex items-center text-2xl font-medium">
        <span className="material-icons-round-outlined mr-2 leading-none">offline_bolt</span>
        <span> {t('settingsPage.performance')}</span>
      </div>
      <ul className="marker:bg-background-color-3 dark:marker:bg-background-color-3 list-disc pl-6">
        <li className="secondary-container toggle-remove-animations-on-battery-power mb-4">
          <div className="description">{t('settingsPage.removeAnimationOnBatteryDescription')}</div>
          <Checkbox
            id="removeAnimationsOnBatteryPower"
            labelContent={t('settingsPage.removeAnimationOnBattery')}
            isChecked={preferences.removeAnimationsOnBatteryPower}
            checkedStateUpdateFunction={(state) =>
              setPreference('removeAnimationsOnBatteryPower', state)
            }
          />
        </li>
        <li className="secondary-container toggle-allow-to-prevent-screen-sleeping mb-4">
          <div className="description">
            {t('settingsPage.allowToPreventScreenSleepingDescription')}
          </div>
          <Checkbox
            id="allowToPreventScreenSleeping"
            labelContent={t('settingsPage.allowToPreventScreenSleeping')}
            isChecked={preferences.allowToPreventScreenSleeping}
            checkedStateUpdateFunction={(state) =>
              setPreference('allowToPreventScreenSleeping', state)
            }
          />
        </li>
        <li className="secondary-container parsing-worker-count-container mb-4">
          <div className="description">{t('settingsPage.parsingWorkerCountDescription')}</div>
          <Dropdown
            className="mt-4"
            name="parsingWorkerCount"
            value={String(preferences.parsingWorkerCount ?? 0)}
            options={PARSING_WORKER_OPTIONS}
            onChange={(e) => {
              const parsed = Number.parseInt(e.currentTarget.value, 10);
              setPreference('parsingWorkerCount', Number.isFinite(parsed) ? parsed : 0);
            }}
          />
        </li>
      </ul>
    </li>
  );
};

export default PerformanceSettings;
