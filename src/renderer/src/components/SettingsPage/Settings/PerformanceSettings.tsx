import { useUiPreferences } from '@renderer/hooks/useSettings';
import type { TFunction } from 'i18next';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import Button from '../../Button';
import Checkbox from '../../Checkbox';

const DEFAULT_WORKER_COUNT = 4;

type WorkerTone = 'success' | 'warning' | 'error';

interface WorkerInsight {
  label: string;
  songsPerMinLabel: string;
  ramLabel: string;
  summary: string;
  tone: WorkerTone;
}

// Measured throughput (songs/sec) & extra RSS (MB) from the 2,205-song benchmark sweep.
const BENCHMARK_POINTS: readonly { workers: number; songsPerSec: number; extraRssMB: number }[] = [
  { workers: 1, songsPerSec: 34.76, extraRssMB: 40 },
  { workers: 2, songsPerSec: 52.78, extraRssMB: 71 },
  { workers: 4, songsPerSec: 72.45, extraRssMB: 168 },
  { workers: 6, songsPerSec: 79.66, extraRssMB: 205 },
  { workers: 8, songsPerSec: 84.6, extraRssMB: 391 },
  { workers: 10, songsPerSec: 85.75, extraRssMB: 445 },
  { workers: 11, songsPerSec: 85.99, extraRssMB: 530 }
];

const TONE_CLASSES: Record<WorkerTone, string> = {
  success: 'text-emerald-600 dark:text-emerald-400',
  warning: 'text-amber-600 dark:text-amber-400',
  error: 'text-font-color-crimson'
};

const interpolateMetrics = (workers: number): { songsPerMin: number; extraRssMB: number } => {
  const first = BENCHMARK_POINTS[0];
  const last = BENCHMARK_POINTS[BENCHMARK_POINTS.length - 1];

  if (workers <= first.workers) {
    return { songsPerMin: Math.round(first.songsPerSec * 60), extraRssMB: first.extraRssMB };
  }
  if (workers >= last.workers) {
    const extraAboveLast = (workers - last.workers) * 55;
    return {
      songsPerMin: Math.round(last.songsPerSec * 60),
      extraRssMB: last.extraRssMB + extraAboveLast
    };
  }

  for (let i = 0; i < BENCHMARK_POINTS.length - 1; i += 1) {
    const a = BENCHMARK_POINTS[i];
    const b = BENCHMARK_POINTS[i + 1];
    if (workers >= a.workers && workers <= b.workers) {
      const ratio = (workers - a.workers) / (b.workers - a.workers);
      const songsPerSec = a.songsPerSec + (b.songsPerSec - a.songsPerSec) * ratio;
      const extraRssMB = a.extraRssMB + (b.extraRssMB - a.extraRssMB) * ratio;
      return {
        songsPerMin: Math.round(songsPerSec * 60),
        extraRssMB: Math.round(extraRssMB)
      };
    }
  }

  return { songsPerMin: Math.round(last.songsPerSec * 60), extraRssMB: last.extraRssMB };
};

const getWorkerInsight = (workers: number, maxThreads: number, t: TFunction): WorkerInsight => {
  const { songsPerMin, extraRssMB } = interpolateMetrics(workers);
  const roundedSongsPerMin = Math.round(songsPerMin / 10) * 10;
  const roundedRam = Math.round(extraRssMB / 5) * 5;
  const songsPerMinLabel = t('settingsPage.parsingWorkersSongsPerMin', {
    count: roundedSongsPerMin.toLocaleString()
  });
  const ramLabel = t('settingsPage.parsingWorkersRamEstimate', { ram: roundedRam });

  if (workers <= 2) {
    return {
      label: t(
        workers === 1
          ? 'settingsPage.parsingWorkersLabelLowestRam'
          : 'settingsPage.parsingWorkersLabelLowRam'
      ),
      songsPerMinLabel,
      ramLabel,
      summary: t(
        workers === 1
          ? 'settingsPage.parsingWorkersSummaryLowestRam'
          : 'settingsPage.parsingWorkersSummaryLowRam'
      ),
      tone: 'warning'
    };
  }

  if (workers <= 6) {
    const labelKey =
      workers === DEFAULT_WORKER_COUNT
        ? 'settingsPage.parsingWorkersLabelBalancedDefault'
        : workers === 6
          ? 'settingsPage.parsingWorkersLabelSweetSpot'
          : 'settingsPage.parsingWorkersLabelBalanced';
    return {
      label: t(labelKey),
      songsPerMinLabel,
      ramLabel,
      summary: t(
        workers === 6
          ? 'settingsPage.parsingWorkersSummarySweetSpot'
          : 'settingsPage.parsingWorkersSummaryBalanced'
      ),
      tone: 'success'
    };
  }

  return {
    label: t(
      workers >= maxThreads
        ? 'settingsPage.parsingWorkersLabelAllThreads'
        : 'settingsPage.parsingWorkersLabelHighRam'
    ),
    songsPerMinLabel,
    ramLabel,
    summary: t(
      workers >= maxThreads
        ? 'settingsPage.parsingWorkersSummaryAllThreads'
        : 'settingsPage.parsingWorkersSummaryHighRam'
    ),
    tone: 'error'
  };
};

const PerformanceSettings = () => {
  const { preferences, setPreference } = useUiPreferences();
  const { t } = useTranslation();

  const maxThreads = Math.max(
    1,
    typeof navigator !== 'undefined' && navigator.hardwareConcurrency
      ? navigator.hardwareConcurrency
      : DEFAULT_WORKER_COUNT
  );
  const defaultClamped = Math.min(DEFAULT_WORKER_COUNT, maxThreads);
  const rawCount = preferences.parsingWorkerCount;
  const selectedWorkers =
    !rawCount || !Number.isFinite(rawCount) || rawCount <= 0
      ? defaultClamped
      : Math.min(maxThreads, Math.max(1, Math.floor(rawCount)));

  const insight = getWorkerInsight(selectedWorkers, maxThreads, t);
  const toneClass = TONE_CLASSES[insight.tone];
  const fillPercent = maxThreads > 1 ? ((selectedWorkers - 1) / (maxThreads - 1)) * 100 : 100;
  const tickValues =
    maxThreads <= 12
      ? Array.from({ length: maxThreads }, (_, idx) => idx + 1)
      : [
          1,
          Math.round(maxThreads * 0.25),
          Math.round(maxThreads * 0.5),
          Math.round(maxThreads * 0.75),
          maxThreads
        ];

  const sliderStyle = {
    '--seek-before-width': `${fillPercent}%`
  } as CSSProperties;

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
          <div className="mt-5 flex flex-wrap items-center gap-4">
            <div className="flex w-1/2 min-w-[280px] flex-col">
              <div className="mb-1 flex items-center justify-between text-sm">
                <span className="text-font-color-highlight dark:text-dark-font-color-highlight font-medium">
                  {t('settingsPage.parsingWorkerCount')}: {selectedWorkers} / {maxThreads}
                </span>
                <span className={`font-medium ${toneClass}`}>{insight.label}</span>
              </div>
              <input
                type="range"
                name="parsingWorkerCount"
                id="parsingWorkerCount"
                aria-label={t('settingsPage.parsingWorkerCount')}
                className="seek-bar-slider thumb-visible before:bg-font-color-highlight hover:before:bg-font-color-highlight dark:before:bg-font-color-highlight dark:hover:before:bg-dark-font-color-highlight relative h-6 w-full appearance-none bg-[transparent] p-0 outline-hidden outline-offset-1 before:absolute before:top-1/2 before:left-0 before:h-1 before:w-[var(--seek-before-width)] before:-translate-y-1/2 before:cursor-pointer before:rounded-3xl before:transition-[width,background] before:content-[''] focus-visible:outline!"
                min={1}
                max={maxThreads}
                step={1}
                value={selectedWorkers}
                onChange={(e) => {
                  const nextWorkers = e.currentTarget.valueAsNumber;
                  if (Number.isFinite(nextWorkers) && nextWorkers >= 1) {
                    setPreference(
                      'parsingWorkerCount',
                      Math.min(maxThreads, Math.floor(nextWorkers))
                    );
                  }
                }}
                style={sliderStyle}
              />
              <div className="mt-0.5 flex justify-between px-0.5 text-xs opacity-70">
                {tickValues.map((step) => (
                  <span
                    key={step}
                    className={
                      step === selectedWorkers
                        ? 'text-font-color-highlight dark:text-dark-font-color-highlight font-semibold opacity-100'
                        : ''
                    }
                  >
                    {step}
                  </span>
                ))}
              </div>
            </div>
            <Button
              label={t('settingsPage.resetToDefault', { count: defaultClamped })}
              iconName="restart_alt"
              isDisabled={selectedWorkers === defaultClamped}
              clickHandler={() => setPreference('parsingWorkerCount', defaultClamped)}
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <span className={`inline-flex items-center gap-1 font-medium ${toneClass}`}>
              <span className="material-icons-round-outlined text-base leading-none">speed</span>
              {insight.songsPerMinLabel}
            </span>
            <span className="opacity-40">·</span>
            <span className={`inline-flex items-center gap-1 font-medium ${toneClass}`}>
              <span className="material-icons-round-outlined text-base leading-none">memory</span>
              {insight.ramLabel}
            </span>
            <span className="opacity-40">—</span>
            <span className={insight.tone === 'error' ? toneClass : 'opacity-80'}>
              {insight.summary}
            </span>
          </div>
        </li>
      </ul>
    </li>
  );
};

export default PerformanceSettings;
