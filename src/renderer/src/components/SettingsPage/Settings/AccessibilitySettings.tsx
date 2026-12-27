import { useUiPreferences } from '@renderer/hooks/useSettings';
import { useTranslation } from 'react-i18next';

import Checkbox from '../../Checkbox';
import CollapsibleSection from "./CollapsibleSection";

const AccessibilitySettings = () => {
  const { preferences, setPreference } = useUiPreferences();
  const { t } = useTranslation();

  return (
    <li
      className="main-container accessibility-settings-container mb-4"
      id="accessibility-settings-container"
    >
    <CollapsibleSection
      defaultOpen={false}
      title={
      <div className="title-container text-font-color-highlight dark:text-dark-font-color-highlight flex items-center text-2xl font-medium">
        <span className="material-icons-round-outlined mr-2">settings_accessibility</span>
        {t('settingsPage.accessibility')}
      </div>
      }
    >
      <ul className="marker:bg-background-color-3 dark:marker:bg-background-color-3 list-disc pl-6">
        <li className="secondary-container toggle-reduced-motion mb-4">
          <div className="description">{t('settingsPage.reducedMotionDescription')}</div>
          <Checkbox
            id="enableReducedMotion"
            labelContent={t('settingsPage.enableReducedMotion')}
            isChecked={preferences.isReducedMotion}
            checkedStateUpdateFunction={(state) => setPreference('isReducedMotion', state)}
          />
        </li>
      </ul>
    </CollapsibleSection>
    </li>
  );
};

export default AccessibilitySettings;
