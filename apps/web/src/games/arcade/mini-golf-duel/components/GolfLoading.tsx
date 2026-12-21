import styles from "./GolfLoading.module.css";

export function GolfLoading({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className={styles.screen} role="status">
      <div className={styles.scene} aria-hidden="true">
        <span className={styles.pin} />
        <span className={styles.ball} />
      </div>
      <strong>Mini Golf Duel</strong>
      {onRetry ? (
        <>
          <span>Couldn’t load the course.</span>
          <button type="button" onClick={onRetry}>Try again</button>
        </>
      ) : <span>Loading course…</span>}
    </div>
  );
}
