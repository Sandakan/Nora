import { type CSSProperties, useEffect, useState } from 'react';

type Props = {
  value: number;
  hertzValue?: number;
  label?: string;
  onChange: (value: number) => void;
};

const EQUALIZER_MIN = -12;
const EQUALIZER_MAX = 12;

const clampEqualizerValue = (value: number) =>
  Math.min(EQUALIZER_MAX, Math.max(EQUALIZER_MIN, value));

const EqualierBand = (props: Props) => {
  const { onChange, value, hertzValue, label } = props;

  // Keep raw input string while focused so typing decimals like 1.25 or "-"
  // isn't snapped mid-entry. The committed value is clamped and rounded on blur.
  const [inputValue, setInputValue] = useState(value.toFixed(1));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setInputValue(value.toFixed(1));
    }
  }, [value, isFocused]);

  const bandWidthStyle: CSSProperties = {};
  bandWidthStyle[`--equalizer-band`] = `${((value + 12) / 24) * 100}%`;

  const displayLabel =
    label ??
    (hertzValue !== undefined
      ? hertzValue > 1000
        ? `${hertzValue / 1000}KHz`
        : `${hertzValue}Hz`
      : '');

  return (
    <div className="section mx-2 flex flex-col text-center xl:mx-1" style={bandWidthStyle}>
      <div className="sliders flex">
        <div className="range-slider flex h-60 w-14 flex-col items-center justify-end pt-2">
          <input
            type="range"
            className="vertical thumb-visible before:bg-font-color-highlight hover:before:bg-font-color-highlight dark:before:bg-dark-font-color-highlight dark:hover:before:bg-dark-font-color-highlight h-10 w-48 -rotate-90 cursor-row-resize appearance-none bg-[transparent] p-0 outline-hidden outline-offset-1 before:absolute before:top-1/2 before:left-0 before:h-1 before:w-[var(--equalizer-band)] before:-translate-y-1/2 before:cursor-pointer before:rounded-3xl before:transition-[width,background] before:content-[''] focus-visible:outline!"
            min={EQUALIZER_MIN}
            value={value}
            max={EQUALIZER_MAX}
            step="0.1"
            onChange={(e) => {
              const val = e.currentTarget.valueAsNumber;
              if (!Number.isNaN(val)) {
                onChange(clampEqualizerValue(val));
              }
            }}
          />
          <span className="scope-min mt-24 text-sm opacity-80">{displayLabel}</span>
          <input
            type="number"
            className="equalizer-band-input border-background-color-2 bg-background-color-1 text-font-color hover:border-font-color-highlight/50 focus:border-font-color-highlight dark:border-dark-background-color-2 dark:bg-dark-background-color-1 dark:text-dark-font-color dark:hover:border-dark-font-color-highlight/50 dark:focus:border-dark-font-color-highlight mt-1 w-14 [appearance:textfield] rounded border px-1 py-0.5 text-center text-xs outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            aria-label={displayLabel}
            min={EQUALIZER_MIN}
            max={EQUALIZER_MAX}
            step="0.1"
            value={inputValue}
            onFocus={() => setIsFocused(true)}
            onChange={(e) => {
              const text = e.currentTarget.value;
              setInputValue(text);
              const val = e.currentTarget.valueAsNumber;
              if (!Number.isNaN(val)) {
                onChange(clampEqualizerValue(val));
              }
            }}
            onBlur={(e) => {
              setIsFocused(false);
              const val = e.currentTarget.valueAsNumber;
              const committed = Number.isNaN(val)
                ? 0
                : clampEqualizerValue(Math.round(val * 10) / 10);
              setInputValue(committed.toFixed(1));
              onChange(committed);
            }}
          />
        </div>
      </div>
    </div>
  );
};

export default EqualierBand;
