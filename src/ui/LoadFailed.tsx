/** Shown where the 3D view or the walk-through would be, when its download failed (connection lost, new version). */
export function LoadFailed() {
  return (
    <div className="load-failed" role="alert">
      <p>The 3D view did not load. Check your connection and try again.</p>
      <button className="btn primary" onClick={() => location.reload()}>
        Reload
      </button>
    </div>
  );
}
