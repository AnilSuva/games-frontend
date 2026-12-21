export function GolfLoading({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="mini-golf-screen" role="status">
      <div className="mini-golf-scene" aria-hidden="true">
        <span className="mini-golf-pin" />
        <span className="mini-golf-ball" />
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
