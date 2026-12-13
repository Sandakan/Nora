let hoverCloseTimer: ReturnType<typeof setTimeout> | null = null;

/** Cancels any pending hover-triggered context menu close timer. */
export function cancelHoverContextMenuClose(): void {
  if (hoverCloseTimer !== null) {
    clearTimeout(hoverCloseTimer);
    hoverCloseTimer = null;
  }
}

/** Schedules closing a hover-triggered context menu after a brief grace delay. */
export function scheduleHoverContextMenuClose(delayMs: number, onClose: () => void): void {
  cancelHoverContextMenuClose();
  hoverCloseTimer = setTimeout(() => {
    hoverCloseTimer = null;
    onClose();
  }, delayMs);
}
