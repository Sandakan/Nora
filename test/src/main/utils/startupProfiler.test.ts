import {
  formatStartupTimingSummary,
  getStartupTimingSummary,
  markStartupOrigin,
  recordPreparedQueryBuild,
  recordStartupPhase,
  resetStartupProfiler
} from '@main/utils/startupProfiler';
import { beforeEach, describe, expect, it } from 'vitest';

describe('startupProfiler', () => {
  beforeEach(() => {
    resetStartupProfiler();
  });

  it('tracks total duration, named phases, and prepared query stats', () => {
    markStartupOrigin(100);
    recordStartupPhase('db.pgliteCreate', 250.456);
    recordStartupPhase('startup.createWindow', 45.1);
    recordPreparedQueryBuild(1.25);
    recordPreparedQueryBuild(3.5);

    const summary = getStartupTimingSummary(550.25);

    expect(summary).toEqual({
      totalToWindowShowMs: 450.25,
      phasesMs: {
        'db.pgliteCreate': 250.46,
        'startup.createWindow': 45.1
      },
      preparedQueries: {
        count: 2,
        totalMs: 4.75,
        maxMs: 3.5
      }
    });

    expect(formatStartupTimingSummary(summary)).toBe(
      '[Startup Timing] window-show -> total: 450.25ms | db.pgliteCreate: 250.46ms | startup.createWindow: 45.10ms | preparedQueries: 2 (4.75ms, max 3.50ms)'
    );
  });

  it('returns zero total when origin was never marked', () => {
    const summary = getStartupTimingSummary(999);
    expect(summary.totalToWindowShowMs).toBe(0);
    expect(summary.preparedQueries).toEqual({ count: 0, totalMs: 0, maxMs: 0 });
  });
});
