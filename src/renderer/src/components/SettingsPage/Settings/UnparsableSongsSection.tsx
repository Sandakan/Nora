import { AppUpdateContext } from '@renderer/contexts/AppUpdateContext';
import { settingsQuery } from '@renderer/queries/settings';
import { useQuery } from '@tanstack/react-query';
import { useSearch } from '@tanstack/react-router';
import { useContext, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import Button from '../../Button';
import UnparsableSongsPrompt from './UnparsableSongsPrompt';

const UnparsableSongsSection = () => {
  const { changePromptMenuData } = useContext(AppUpdateContext);
  const { t } = useTranslation();
  const { section, highlightPath } = useSearch({ from: '/main-player/settings/' });

  const { data: unparsableSongs = [] } = useQuery(settingsQuery.unparsableSongs);
  const sectionRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (section !== 'unparsable-songs') return;

    sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    changePromptMenuData(
      true,
      <UnparsableSongsPrompt highlightPath={highlightPath} />,
      'unparsable-songs-prompt'
    );
  }, [section, highlightPath, changePromptMenuData]);

  if (unparsableSongs.length === 0) {
    return null;
  }

  return (
    <ul className="marker:bg-background-color-3 dark:marker:bg-background-color-3 mt-8 list-disc pl-6">
      <li
        ref={sectionRef}
        id="unparsable-songs-section"
        className="secondary-container unparsable-songs mb-4"
      >
        <div className="description">{t('settingsPage.unparsableSongsDescription')}</div>
        <div className="mt-2">
          <Button
            label={`${t('settingsPage.manageUnparsableSongs')} (${unparsableSongs.length})`}
            iconName="broken_image"
            clickHandler={() =>
              changePromptMenuData(
                true,
                <UnparsableSongsPrompt />,
                'unparsable-songs-prompt'
              )
            }
          />
        </div>
      </li>
    </ul>
  );
};

export default UnparsableSongsSection;
