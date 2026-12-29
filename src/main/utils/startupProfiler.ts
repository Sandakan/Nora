export interface StartupPreparedQueryStats {
  count: number;
  totalMs: number;
  maxMs: number;
}

export interface StartupTimingSummary {
  totalToWindowShowMs: number;
  phasesMs: Record<string, number>;
  preparedQueries: StartupPreparedQueryStats;
}

const roundMs = (value: number): number => Number(value.toFixed(2));

let originMs: number | null = null;
const phases = new Map<string, number>();
let preparedQueryCount = 0;
let preparedQueryTotalMs = 0;
let preparedQueryMaxMs = 0;

export const markStartupOrigin = (now: number = performance.now()): void => {
  originMs = now;
};

export const recordStartupPhase = (name: string, durationMs: number): void => {
  phases.set(name, roundMs(durationMs));
};

export const recordPreparedQueryBuild = (durationMs: number): void => {
  preparedQueryCount += 1;
  preparedQueryTotalMs += durationMs;
  if (durationMs > preparedQueryMaxMs) {
    preparedQueryMaxMs = durationMs;
  }
};

export const getStartupTimingSummary = (now: number = performance.now()): StartupTimingSummary => {
  const totalToWindowShowMs = originMs !== null ? roundMs(now - originMs) : 0;
  const phasesMs: Record<string, number> = {};
  for (const [name, durationMs] of phases) {
    phasesMs[name] = durationMs;
  }

  return {
    totalToWindowShowMs,
    phasesMs,
    preparedQueries: {
      count: preparedQueryCount,
      totalMs: roundMs(preparedQueryTotalMs),
      maxMs: roundMs(preparedQueryMaxMs)
    }
  };
};

export const formatStartupTimingSummary = (summary: StartupTimingSummary): string => {
  const phaseParts = Object.entries(summary.phasesMs).map(
    ([name, ms]) => `${name}: ${ms.toFixed(2)}ms`
  );
  const { count, totalMs, maxMs } = summary.preparedQueries;
  phaseParts.push(`preparedQueries: ${count} (${totalMs.toFixed(2)}ms, max ${maxMs.toFixed(2)}ms)`);

  return `[Startup Timing] window-show -> total: ${summary.totalToWindowShowMs.toFixed(2)}ms | ${phaseParts.join(' | ')}`;
};

export const resetStartupProfiler = (): void => {
  originMs = null;
  phases.clear();
  preparedQueryCount = 0;
  preparedQueryTotalMs = 0;
  preparedQueryMaxMs = 0;
};
