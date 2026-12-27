import os from 'os';
import { Worker } from 'worker_threads';

import logger from '../logger';
import { resolveSongParseWorkerUrl } from '../utils/resolveAppPaths';
import type {
  GeneratePaletteWorkerPayload,
  ParsedSongWorkerPayload,
  SerializedWorkerError,
  WorkerRequest,
  WorkerResponse
} from './parseWorkerTypes';

const IDLE_TIMEOUT_MS = 20_000;
const MAX_WORKER_RESPAWNS = 8;

type TaskPayload = ParsedSongWorkerPayload | GeneratePaletteWorkerPayload;

interface QueuedTask {
  request: WorkerRequest;
  resolve: (payload: TaskPayload) => void;
  reject: (error: Error) => void;
  signal?: AbortSignal;
  onAbort?: () => void;
  retriesLeft: number;
}

interface PoolWorkerEntry {
  worker: Worker;
  activeTask: QueuedTask | null;
  idleTimer: NodeJS.Timeout | null;
  retiring: boolean;
}

let configuredWorkerCount = 0;
let workerCountProvider: (() => Promise<number>) | null = null;
let nextTaskId = 1;
let respawnCount = 0;
let isShuttingDown = false;

const activeWorkers = new Set<PoolWorkerEntry>();
const taskQueue: QueuedTask[] = [];

export const getDefaultWorkerCount = (parallelism = os.availableParallelism()): number =>
  Math.min(4, Math.max(2, parallelism - 2));

export const resolveEffectiveWorkerCount = (
  preferenceCount = 0,
  envValue = process.env.NORA_PARSE_WORKERS,
  parallelism = os.availableParallelism()
): number => {
  const maxAllowed = Math.max(1, parallelism);
  const clamp = (n: number) => Math.min(maxAllowed, Math.max(1, Math.floor(n)));

  if (envValue !== undefined && envValue.trim() !== '') {
    const parsedEnv = Number(envValue);
    if (Number.isFinite(parsedEnv) && parsedEnv >= 1) {
      return clamp(parsedEnv);
    }
  }

  if (Number.isFinite(preferenceCount) && preferenceCount >= 1) {
    return clamp(preferenceCount);
  }

  return clamp(getDefaultWorkerCount(parallelism));
};

export const setWorkerCountProvider = (provider: () => Promise<number>): void => {
  workerCountProvider = provider;
};

export const setConfiguredWorkerCount = (count: number): void => {
  configuredWorkerCount = Number.isFinite(count) && count >= 0 ? Math.floor(count) : 0;
};

export const getEffectivePoolSize = async (): Promise<number> => {
  let pref = configuredWorkerCount;
  if (workerCountProvider) {
    try {
      pref = await workerCountProvider();
    } catch {
      pref = configuredWorkerCount;
    }
  }
  return resolveEffectiveWorkerCount(pref);
};

const toError = (serialized: SerializedWorkerError): Error => {
  const err = new Error(serialized.message);
  if (serialized.name) err.name = serialized.name;
  if (serialized.code) (err as NodeJS.ErrnoException).code = serialized.code;
  return err;
};

const resolveWorkerEntryUrl = (): URL => {
  const currentDir = typeof import.meta.dirname === 'string' ? import.meta.dirname : __dirname;
  return resolveSongParseWorkerUrl(currentDir);
};

const clearIdleTimer = (entry: PoolWorkerEntry): void => {
  if (entry.idleTimer) {
    clearTimeout(entry.idleTimer);
    entry.idleTimer = null;
  }
};

const scheduleIdleTermination = (entry: PoolWorkerEntry): void => {
  clearIdleTimer(entry);
  entry.idleTimer = setTimeout(() => {
    if (!entry.activeTask && activeWorkers.has(entry)) {
      activeWorkers.delete(entry);
      entry.worker.terminate().catch(() => undefined);
    }
  }, IDLE_TIMEOUT_MS);
  entry.idleTimer.unref?.();
};

const cleanupTaskAbort = (task: QueuedTask): void => {
  if (task.signal && task.onAbort) {
    task.signal.removeEventListener('abort', task.onAbort);
    task.onAbort = undefined;
  }
};

const retireWorker = (entry: PoolWorkerEntry): void => {
  clearIdleTimer(entry);
  activeWorkers.delete(entry);
  entry.worker.terminate().catch(() => undefined);
};

const dispatchNext = (entry: PoolWorkerEntry): void => {
  if (entry.activeTask || isShuttingDown) return;

  if (entry.retiring) {
    retireWorker(entry);
    return;
  }

  while (taskQueue.length > 0) {
    const next = taskQueue.shift()!;
    if (next.signal?.aborted) {
      cleanupTaskAbort(next);
      next.reject(
        next.signal.reason instanceof Error ? next.signal.reason : new Error('Worker task aborted')
      );
      continue;
    }

    clearIdleTimer(entry);
    entry.activeTask = next;
    entry.worker.postMessage(next.request);
    return;
  }

  scheduleIdleTermination(entry);
};

const handleWorkerFailure = (entry: PoolWorkerEntry, reason: Error): void => {
  clearIdleTimer(entry);
  const failedTask = entry.activeTask;
  entry.activeTask = null;
  activeWorkers.delete(entry);

  if (failedTask) {
    if (failedTask.retriesLeft > 0 && !failedTask.signal?.aborted && !isShuttingDown) {
      failedTask.retriesLeft -= 1;
      logger.warn('Song parse worker crashed; retrying task on replacement worker.', {
        error: reason.message,
        taskId: failedTask.request.id
      });
      taskQueue.unshift(failedTask);
    } else {
      cleanupTaskAbort(failedTask);
      failedTask.reject(reason);
    }
  }

  if (!isShuttingDown && taskQueue.length > 0 && respawnCount < MAX_WORKER_RESPAWNS) {
    respawnCount += 1;
    spawnWorker();
  } else if (respawnCount >= MAX_WORKER_RESPAWNS) {
    while (taskQueue.length > 0) {
      const queued = taskQueue.shift()!;
      cleanupTaskAbort(queued);
      queued.reject(new Error('Song parse worker pool exhausted respawn limit.'));
    }
  }
};

const spawnWorker = (): PoolWorkerEntry => {
  const workerUrl = resolveWorkerEntryUrl();
  const worker = new Worker(workerUrl, {
    env: process.env
  });

  const entry: PoolWorkerEntry = {
    worker,
    activeTask: null,
    idleTimer: null,
    retiring: false
  };

  worker.on('message', (msg: WorkerResponse) => {
    const task = entry.activeTask;
    entry.activeTask = null;
    if (task && task.request.id === msg.id) {
      cleanupTaskAbort(task);
      if (msg.ok) {
        task.resolve(msg.payload);
      } else {
        task.reject(toError(msg.error));
      }
    }
    dispatchNext(entry);
  });

  worker.on('error', (err) => {
    logger.error('Song parse worker encountered an error.', { error: err });
    handleWorkerFailure(entry, err instanceof Error ? err : new Error(String(err)));
  });

  worker.on('exit', (code) => {
    if (!activeWorkers.has(entry)) return;
    const err = new Error(`Song parse worker exited unexpectedly with code ${code}`);
    if (code !== 0 || entry.activeTask) {
      handleWorkerFailure(entry, err);
    } else {
      clearIdleTimer(entry);
      activeWorkers.delete(entry);
    }
  });

  activeWorkers.add(entry);
  dispatchNext(entry);
  return entry;
};

const ensureCapacity = async (overrideConcurrency?: number): Promise<void> => {
  const targetSize =
    overrideConcurrency && overrideConcurrency >= 1
      ? Math.floor(overrideConcurrency)
      : await getEffectivePoolSize();

  const liveWorkers = Array.from(activeWorkers).filter((entry) => !entry.retiring);
  if (liveWorkers.length > targetSize) {
    // Prefer retiring idle workers first; mark excess busy workers to exit after their active task.
    const sorted = [...liveWorkers].sort(
      (a, b) => Number(Boolean(a.activeTask)) - Number(Boolean(b.activeTask))
    );
    const excessCount = liveWorkers.length - targetSize;
    for (let i = 0; i < excessCount; i += 1) {
      const entry = sorted[i];
      entry.retiring = true;
      if (!entry.activeTask) {
        retireWorker(entry);
      }
    }
  }

  let nonRetiringCount = Array.from(activeWorkers).filter((entry) => !entry.retiring).length;
  const desired = Math.min(targetSize, Math.max(1, taskQueue.length + nonRetiringCount));
  while (nonRetiringCount < desired && !isShuttingDown) {
    spawnWorker();
    nonRetiringCount += 1;
  }

  for (const entry of activeWorkers) {
    if (!entry.activeTask && !entry.retiring) {
      dispatchNext(entry);
    }
  }
};

const enqueueTask = <T extends TaskPayload>(
  request: WorkerRequest,
  signal?: AbortSignal,
  overrideConcurrency?: number
): Promise<T> => {
  if (isShuttingDown) {
    return Promise.reject(new Error('Song parse worker pool is shutting down.'));
  }
  if (signal?.aborted) {
    return Promise.reject(
      signal.reason instanceof Error ? signal.reason : new Error('Worker task aborted')
    );
  }

  return new Promise<T>((resolve, reject) => {
    const task: QueuedTask = {
      request,
      resolve: resolve as (payload: TaskPayload) => void,
      reject,
      signal,
      retriesLeft: 1
    };

    if (signal) {
      const onAbort = () => {
        const idx = taskQueue.indexOf(task);
        if (idx !== -1) {
          taskQueue.splice(idx, 1);
          cleanupTaskAbort(task);
          reject(signal.reason instanceof Error ? signal.reason : new Error('Worker task aborted'));
        }
      };
      task.onAbort = onAbort;
      signal.addEventListener('abort', onAbort, { once: true });
    }

    taskQueue.push(task);
    ensureCapacity(overrideConcurrency).catch((err) => {
      const idx = taskQueue.indexOf(task);
      if (idx !== -1) {
        taskQueue.splice(idx, 1);
        cleanupTaskAbort(task);
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  });
};

export const parseSongInWorker = (
  songPath: string,
  artworkSaveDir: string,
  defaultSongCoverPath: string,
  signal?: AbortSignal,
  overrideConcurrency?: number
): Promise<ParsedSongWorkerPayload> => {
  const id = nextTaskId++;
  return enqueueTask<ParsedSongWorkerPayload>(
    {
      id,
      type: 'parseSong',
      songPath,
      artworkSaveDir,
      defaultSongCoverPath
    },
    signal,
    overrideConcurrency
  );
};

export const generatePaletteInWorker = (
  artworkPath: string,
  signal?: AbortSignal,
  overrideConcurrency?: number
): Promise<GeneratePaletteWorkerPayload> => {
  const id = nextTaskId++;
  return enqueueTask<GeneratePaletteWorkerPayload>(
    {
      id,
      type: 'generatePalette',
      artworkPath
    },
    signal,
    overrideConcurrency
  );
};

export const shutdownWorkerPool = async (): Promise<void> => {
  isShuttingDown = true;

  while (taskQueue.length > 0) {
    const task = taskQueue.shift()!;
    cleanupTaskAbort(task);
    task.reject(new Error('Song parse worker pool shut down.'));
  }

  const workers = Array.from(activeWorkers);
  activeWorkers.clear();

  await Promise.allSettled(
    workers.map(async (entry) => {
      clearIdleTimer(entry);
      if (entry.activeTask) {
        cleanupTaskAbort(entry.activeTask);
        entry.activeTask.reject(new Error('Song parse worker pool shut down.'));
        entry.activeTask = null;
      }
      await entry.worker.terminate();
    })
  );

  // Allow pool to be used again in tests after explicit shutdown
  isShuttingDown = false;
  respawnCount = 0;
};

export const getActiveWorkerCount = (): number => activeWorkers.size;
