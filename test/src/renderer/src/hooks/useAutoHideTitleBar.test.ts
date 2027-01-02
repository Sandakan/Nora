import type { FocusEvent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createHookTestHarness } from './testUtils';

const { harnessRef } = vi.hoisted(() => ({
  harnessRef: {
    current: null as ReturnType<typeof createHookTestHarness> | null
  }
}));

vi.mock('react', () => ({
  useCallback: (fn: unknown) => fn,
  useEffect: (fn: () => void | (() => void)) => harnessRef.current?.useEffect(fn),
  useRef: <T>(initial: T) => harnessRef.current!.useRef(initial),
  useState: <T>(initial: T) => harnessRef.current!.useState(initial)
}));

harnessRef.current = createHookTestHarness();

import {
  type UseAutoHideTitleBarOptions,
  useAutoHideTitleBar
} from '@renderer/hooks/useAutoHideTitleBar';

function renderHook(options?: UseAutoHideTitleBarOptions) {
  harnessRef.current!.beginRender();
  // oxlint-disable-next-line react-hooks/rules-of-hooks
  return useAutoHideTitleBar(options);
}

describe('useAutoHideTitleBar', () => {
  beforeEach(() => {
    harnessRef.current!.reset();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts hidden when autoHide is enabled and forceVisible is false', () => {
    const result = renderHook();
    expect(result.isTitleBarVisible).toBe(false);
  });

  it('stays visible when autoHide is false', () => {
    const result = renderHook({ autoHide: false });
    expect(result.isTitleBarVisible).toBe(true);
  });

  it('stays visible when forceVisible is true', () => {
    const result = renderHook({ autoHide: true, forceVisible: true });
    expect(result.isTitleBarVisible).toBe(true);
  });

  it('shows on mouse enter and hides immediately on mouse leave when hideDelayMs is 0', () => {
    let result = renderHook();
    expect(result.isTitleBarVisible).toBe(false);

    result.onMouseEnter();
    result = renderHook();
    expect(result.isTitleBarVisible).toBe(true);

    result.onMouseLeave();
    result = renderHook();
    expect(result.isTitleBarVisible).toBe(false);
  });

  it('delays hiding on mouse leave when hideDelayMs is set and cancels on re-enter', () => {
    let result = renderHook({ hideDelayMs: 250 });

    result.onMouseEnter();
    result = renderHook({ hideDelayMs: 250 });
    expect(result.isTitleBarVisible).toBe(true);

    result.onMouseLeave();
    vi.advanceTimersByTime(100);
    result = renderHook({ hideDelayMs: 250 });
    expect(result.isTitleBarVisible).toBe(true);

    // Re-enter before timeout fires — pending hide must be cancelled
    result.onMouseEnter();
    vi.advanceTimersByTime(300);
    result = renderHook({ hideDelayMs: 250 });
    expect(result.isTitleBarVisible).toBe(true);

    // Leaving again hides after the full delay
    result.onMouseLeave();
    vi.advanceTimersByTime(249);
    result = renderHook({ hideDelayMs: 250 });
    expect(result.isTitleBarVisible).toBe(true);

    vi.advanceTimersByTime(1);
    result = renderHook({ hideDelayMs: 250 });
    expect(result.isTitleBarVisible).toBe(false);
  });

  it('clears pending hide timeout on unmount', () => {
    let result = renderHook({ hideDelayMs: 250 });

    result.onMouseEnter();
    result = renderHook({ hideDelayMs: 250 });
    result.onMouseLeave();

    harnessRef.current!.runCleanups();

    vi.advanceTimersByTime(500);
    result = renderHook({ hideDelayMs: 250 });
    expect(result.isTitleBarVisible).toBe(true);
  });

  it('keeps title bar visible while focus stays inside currentTarget and hides when focus leaves', () => {
    let result = renderHook();

    result.onFocus();
    result = renderHook();
    expect(result.isTitleBarVisible).toBe(true);

    const innerChild = {} as Node;
    const outerNode = {} as Node;
    const currentTarget = {
      contains: vi.fn((node: Node | null) => node === innerChild)
    } as unknown as HTMLElement;

    result.onBlur({ currentTarget, relatedTarget: innerChild } as FocusEvent<HTMLElement>);
    result = renderHook();
    expect(result.isTitleBarVisible).toBe(true);

    result.onBlur({ currentTarget, relatedTarget: outerNode } as FocusEvent<HTMLElement>);
    result = renderHook();
    expect(result.isTitleBarVisible).toBe(false);
  });
});
