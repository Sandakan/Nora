import { store } from '@renderer/store/store';
import { useSelector } from '@tanstack/react-store';
import { useContext, useMemo } from 'react';

import { AppUpdateContext } from '../contexts/AppUpdateContext';
import Checkbox from './Checkbox';

type Props = {
  id: number;
  selectionType: QueueTypes;
  className?: string;
};

const MultipleSelectionCheckbox = (props: Props) => {
  const { id, selectionType, className = '' } = props;
  const multipleSelectionsData = useSelector(store, (state) => state.multipleSelectionsData);

  const { updateMultipleSelections } = useContext(AppUpdateContext);

  const isChecked = useMemo(() => {
    if (multipleSelectionsData.selectionType !== selectionType) return false;
    if (multipleSelectionsData.multipleSelections.length <= 0) return false;
    if (multipleSelectionsData.multipleSelections.some((selectionId) => selectionId === id))
      return true;
    return false;
  }, [id, multipleSelectionsData, selectionType]);

  return (
    <Checkbox
      id={String(id)}
      isChecked={isChecked}
      checkedStateUpdateFunction={(state) =>
        updateMultipleSelections(id, selectionType, state ? 'remove' : 'add')
      }
      className={`dark:peer-checked:[&>.checkmark]:border-font-color-highlight! dark:peer-checked:[&>.checkmark]:bg-font-color-highlight! dark:peer-checked:[&>.checkmark]:text-font-color-highlight! peer-checked:[&>.checkmark]:shadow-lg! ${
        multipleSelectionsData.isEnabled ? '' : 'hidden'
      } m-0! ${className}`}
    />
  );
};

export default MultipleSelectionCheckbox;
