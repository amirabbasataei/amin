/** شمسه‌ای که کشیده می‌شود: نشان موفقیت */
export function Success({ tone = "good" }: { tone?: "good" | "wait" | "bad" }) {
  return (
    <svg
      className={`success success-${tone} mx-auto`}
      width="112"
      height="112"
      viewBox="0 0 40 40"
      aria-hidden
    >
      <rect className="draw" pathLength={1} x="8" y="8" width="24" height="24" rx="2" />
      <rect
        className="draw draw-2"
        pathLength={1}
        x="8"
        y="8"
        width="24"
        height="24"
        rx="2"
        transform="rotate(45 20 20)"
      />
      {tone === "good" && (
        <path className="draw draw-3" pathLength={1} d="m14 20.5 4.2 4.2 8-8.5" />
      )}
      {tone === "wait" && <path className="draw draw-3" pathLength={1} d="M20 13.5v7l4 2.5" />}
    </svg>
  );
}
