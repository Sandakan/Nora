import { useUiPreferences } from '@renderer/hooks/useSettings';
import { useTranslation } from 'react-i18next';

import Checkbox from '../../Checkbox';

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
      </ul>
    </li>
  );
};

export default PerformanceSettings;
