import { useUiPreferences } from '@renderer/hooks/useSettings';
import { useSelector } from '@tanstack/react-store';
import { useContext, useRef, type CSSProperties } from 'react';

import { AppUpdateContext } from '../contexts/AppUpdateContext';
import { store } from '../store/store';

type Props = {
  id: string;
  name: string;
  className?: string;
  sliderOpacity?: number;
  onSeek?: (currentPosition: number) => void;
};

const VolumeSlider = (props: Props) => {
  const { preferences } = useUiPreferences();
  const volume = useSelector(store, (state) => state.player.volume.value);

  const { updateVolume } = useContext(AppUpdateContext);
  const { id, name, className, sliderOpacity, onSeek } = props;

  const volumeSliderRef = useRef<HTMLInputElement>(null);

  const volumeBarCssProperties: CSSProperties = {};
  volumeBarCssProperties['--volume-before-width'] = `${volume}%`;
  if (sliderOpacity !== undefined) volumeBarCssProperties['--slider-opacity'] = `${sliderOpacity}`;

  const changeVolume = (value: number) => {
    updateVolume(value);
    if (onSeek) onSeek(value);
  };

  return (
    <input
      type="range"
      id={id}
      name={name}
      className={`before:bg-seekbar-background-color hover:before:bg-font-color-highlight dark:before:bg-dark-seekbar-background-color/75 dark:hover:before:bg-dark-font-color-highlight relative float-left m-0 h-6 w-full appearance-none bg-[transparent] p-0 outline-hidden outline-offset-1 before:absolute before:top-1/2 before:left-0 before:h-1 before:w-[var(--volume-before-width)] before:-translate-y-1/2 before:cursor-pointer before:rounded-3xl before:transition-[width,background] before:content-[''] focus-visible:outline! ${className}`}
      min={0}
      max={100}
      value={volume}
      onChange={(e) => changeVolume(Number(e.target.value))}
      aria-label="Volume slider"
      style={volumeBarCssProperties}
      title={Math.round(volume).toString()}
      onWheel={(e) => {
        const scrollIncrement = preferences?.seekbarScrollInterval;
        const incrementValue = e.deltaY > 0 ? -scrollIncrement : scrollIncrement;
        let value = volume + incrementValue;

        if (value > 100) value = 100;
        if (value < 0) value = 0;
        changeVolume(value);
      }}
      ref={volumeSliderRef}
    />
  );
};

export default VolumeSlider;
