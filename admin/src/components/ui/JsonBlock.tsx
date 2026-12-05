/** Machine data (already redacted by the server) shown as it is, left to right. Nothing when empty. */
export function JsonBlock({ value, label }: { value: unknown; label: string }) {
  const empty =
    value === null ||
    value === undefined ||
    (typeof value === "object" && Object.keys(value).length === 0);
  if (empty) return <span className="text-muted">—</span>;
  return (
    <pre
      dir="ltr"
      aria-label={label}
      // A scrollable region must be reachable by keyboard (axe: scrollable-region-focusable).
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      className="max-h-48 max-w-xl overflow-auto rounded-md bg-sheet p-2 text-start font-mono text-xs"
    >
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}
