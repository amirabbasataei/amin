const sizes = { sm: "size-9", md: "size-10" };

/** Gradient colour swatches; `colors` maps an id to its two gradient stops and a Persian name. */
export function SwatchPicker({
  colors,
  value,
  onChange,
  size = "md",
}: {
  colors: Record<string, { from: string; to: string; name: string }>;
  value: string;
  onChange: (id: string) => void;
  size?: keyof typeof sizes;
}) {
  return (
    <div className="flex flex-wrap gap-3">
      {Object.entries(colors).map(([k, c]) => (
        <button
          key={k}
          type="button"
          aria-label={c.name}
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          className={`press rounded-full ${sizes[size]} ${value === k ? "pop ring-2 ring-ink ring-offset-2" : ""}`}
          style={{ background: `linear-gradient(135deg, ${c.from}, ${c.to})` }}
        />
      ))}
    </div>
  );
}
