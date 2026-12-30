/**
 * Runs a circular View Transition reveal expanding outward from `originElement`
 * while waiting for the `.dark` class in the DOM to reflect the theme change.
 */
export function startThemeTransition(
  originElement: HTMLElement | null,
  wasDark: boolean,
  changeTheme: () => Promise<unknown> | void
) {
  if (
    !originElement ||
    !document.startViewTransition ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    changeTheme();
    return;
  }

  const rect = originElement.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  const transition = document.startViewTransition(async () => {
    const domUpdated = new Promise<void>((resolve) => {
      const observer = new MutationObserver(() => {
        const isNowDark = document.querySelector('.dark') !== null;
        if (isNowDark !== wasDark) {
          observer.disconnect();
          requestAnimationFrame(() => resolve());
        }
      });
      observer.observe(document.body, {
        attributes: true,
        subtree: true,
        attributeFilter: ['class']
      });
      setTimeout(() => {
        observer.disconnect();
        resolve();
      }, 500);
    });

    await changeTheme();
    await domUpdated;
  });

  transition.ready
    .then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`
          ]
        },
        {
          duration: 500,
          easing: 'ease-in-out',
          pseudoElement: '::view-transition-new(root)'
        }
      );
    })
    .catch(() => {});
}
