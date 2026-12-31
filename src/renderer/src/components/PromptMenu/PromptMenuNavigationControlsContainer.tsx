import { store } from '@renderer/store/store';
import { useSelector } from '@tanstack/react-store';
import { useContext, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { AppUpdateContext } from '../../contexts/AppUpdateContext';
import Button from '../Button';

const PromptMenuNavigationControlsContainer = () => {
  const promptMenuData = useSelector(store, (state) => state.promptMenuData);
  const { updatePromptMenuHistoryIndex } = useContext(AppUpdateContext);
  const { t } = useTranslation();

  const { noOfPrompts, promptActiveIndex } = useMemo(() => {
    return {
      promptActiveIndex: promptMenuData.currentActiveIndex + 1,
      noOfPrompts: promptMenuData.noOfPrompts
    };
  }, [promptMenuData.currentActiveIndex, promptMenuData.noOfPrompts]);

  return (
    <div className="navigation-controls-container flex w-fit items-center justify-between gap-2">
      <Button
        iconName="arrow_back"
        iconClassName="material-icons-round-outlined text-xl!"
        className={`previousPageBtn hover:bg-background-color-2 hover:text-font-color-highlight dark:hover:bg-dark-background-color-2 dark:hover:text-dark-font-color-highlight invisible !mr-0 flex h-fit -translate-x-8 !rounded-md !border-0 !px-2 !py-1 opacity-0 outline-offset-1 transition-all! ${
          promptActiveIndex > 1
            ? 'app-region-no-drag visible translate-x-0 opacity-100 focus-visible:outline!'
            : ''
        }`}
        clickHandler={() => updatePromptMenuHistoryIndex('decrement')}
        tooltipLabel={t('titleBar.goBack')}
      />

      <Button
        iconName="arrow_forward"
        iconClassName="material-icons-round-outlined text-xl!"
        className={`forwardPageBtn hover:bg-background-color-2 hover:text-font-color-highlight dark:hover:bg-dark-background-color-2 dark:hover:text-dark-font-color-highlight invisible !mr-0 flex h-fit translate-x-8 !rounded-md !border-0 !px-2 !py-1 opacity-0 outline-offset-1 transition-all! ${
          noOfPrompts !== 0 && promptActiveIndex < noOfPrompts
            ? 'app-region-no-drag visible translate-x-0 opacity-100 focus-visible:outline!'
            : ''
        }`}
        clickHandler={() => updatePromptMenuHistoryIndex('increment')}
        tooltipLabel={t('titleBar.goForward')}
      />
    </div>
  );
};

export default PromptMenuNavigationControlsContainer;
