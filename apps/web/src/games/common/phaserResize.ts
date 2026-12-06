import type Phaser from "phaser";

/**
 * Keeps a Phaser Scale Manager instance synchronized with container and viewport
 * dimension changes (including entering or exiting browser fullscreen).
 */
export function observePhaserResize(
  container: HTMLElement | null,
  getGame: () => Phaser.Game | null,
): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  let rafId: number | null = null;
  const refreshScale = () => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
    }
    rafId = window.requestAnimationFrame(() => {
      rafId = null;
      const game = getGame();
      if (game?.scale) {
        game.scale.refresh();
      }
    });
  };

  let resizeObserver: ResizeObserver | null = null;
  if (container && typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(refreshScale);
    resizeObserver.observe(container);
  }
  window.addEventListener("resize", refreshScale);

  return () => {
    window.removeEventListener("resize", refreshScale);
    resizeObserver?.disconnect();
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
    }
  };
}
