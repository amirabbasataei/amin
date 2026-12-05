/** Waiting for the server. `label` is read out; the dot is decoration. */
export function Spinner({ label }: { label: string }) {
  return (
    <div role="status" className="grid place-items-center py-10">
      <span
        aria-hidden
        className="size-8 animate-spin rounded-full border-4 border-lapis-soft border-t-lapis"
      />
      <span className="sr-only">{label}</span>
    </div>
  );
}
