export interface BenchmarkRuntimeState {
  tempUserDataDir: string;
  suppressAutoGeneratePalettes: boolean;
  suppressBackgroundFeatureIndexing: boolean;
  onRendererMessage?: (props: MessageToRendererProps) => void;
  onSongParsed?: (songPath: string, durationMs: number) => void;
}

const STATE_KEY = Symbol.for('nora.benchmark.runtimeState');

type GlobalWithBenchmarkState = typeof globalThis & {
  [STATE_KEY]?: BenchmarkRuntimeState;
};

export const initBenchmarkState = (tempUserDataDir: string): BenchmarkRuntimeState => {
  const state: BenchmarkRuntimeState = {
    tempUserDataDir,
    suppressAutoGeneratePalettes: true,
    suppressBackgroundFeatureIndexing: true
  };
  (globalThis as GlobalWithBenchmarkState)[STATE_KEY] = state;
  return state;
};

export const getBenchmarkState = (): BenchmarkRuntimeState => {
  const state = (globalThis as GlobalWithBenchmarkState)[STATE_KEY];
  if (!state) {
    throw new Error(
      'Benchmark runtime state has not been initialized by test/benchmarks/setup.ts.'
    );
  }
  return state;
};
