/** Lightweight React hook mock harness for Vitest unit tests running in the Node environment. */
export function createHookTestHarness() {
  const stateSlots: unknown[] = [];
  const refSlots: Array<{ current: unknown }> = [];
  const effectCleanups: Array<() => void> = [];
  let stateIdx = 0;
  let refIdx = 0;

  return {
    reset() {
      stateSlots.length = 0;
      refSlots.length = 0;
      effectCleanups.length = 0;
      stateIdx = 0;
      refIdx = 0;
    },
    beginRender() {
      stateIdx = 0;
      refIdx = 0;
    },
    runCleanups() {
      effectCleanups.forEach((cleanup) => cleanup());
      effectCleanups.length = 0;
    },
    useCallback<T>(fn: T): T {
      return fn;
    },
    useEffect(fn: () => void | (() => void)) {
      const cleanup = fn();
      if (typeof cleanup === 'function') {
        effectCleanups.push(cleanup);
      }
    },
    useRef<T>(initial: T): { current: T } {
      const idx = refIdx++;
      if (!(idx in refSlots)) {
        refSlots[idx] = { current: initial };
      }
      return refSlots[idx] as { current: T };
    },
    useState<T>(initial: T): readonly [T, (next: T | ((prev: T) => T)) => void] {
      const idx = stateIdx++;
      if (!(idx in stateSlots)) {
        stateSlots[idx] = initial;
      }
      const setState = (next: T | ((prev: T) => T)) => {
        stateSlots[idx] =
          typeof next === 'function' ? (next as (prev: T) => T)(stateSlots[idx] as T) : next;
      };
      return [stateSlots[idx] as T, setState] as const;
    }
  };
}
