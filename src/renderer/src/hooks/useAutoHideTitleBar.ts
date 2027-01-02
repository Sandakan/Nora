import { type FocusEvent, useCallback, useEffect, useRef, useState } from 'react';

export type UseAutoHideTitleBarOptions = {
  autoHide?: boolean;
  forceVisible?: boolean;
  hideDelayMs?: number;
};

export function useAutoHideTitleBar(options: UseAutoHideTitleBarOptions = {}) {
  const { autoHide = true, forceVisible = false, hideDelayMs = 0 } = options;

  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const hideTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isTitleBarVisible = !autoHide || forceVisible || isHovered || isFocused;

  const clearHideTimeout = useCallback(() => {
    if (hideTimeoutRef.current) {
      clearTimeout(hideTimeoutRef.current);
      hideTimeoutRef.current = null;
    }
  }, []);

  const onMouseEnter = useCallback(() => {
    clearHideTimeout();
    setIsHovered(true);
  }, [clearHideTimeout]);

  const onMouseLeave = useCallback(() => {
    clearHideTimeout();
    if (hideDelayMs > 0) {
      hideTimeoutRef.current = setTimeout(() => {
        hideTimeoutRef.current = null;
        setIsHovered(false);
      }, hideDelayMs);
    } else {
      setIsHovered(false);
    }
  }, [clearHideTimeout, hideDelayMs]);

  const onFocus = useCallback(() => {
    setIsFocused(true);
  }, []);

  const onBlur = useCallback((event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsFocused(false);
    }
  }, []);

  useEffect(() => {
    return () => clearHideTimeout();
  }, [clearHideTimeout]);

  return {
    isTitleBarVisible,
    onMouseEnter,
    onMouseLeave,
    onFocus,
    onBlur
  };
}
