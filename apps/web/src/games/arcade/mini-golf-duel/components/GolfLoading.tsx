export function GolfLoading({
  onRetry,
  statusText = "Loading course…",
}: {
  onRetry?: () => void;
  statusText?: string;
}) {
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
      ) : <span>{statusText}</span>}
    </div>
  );
}
