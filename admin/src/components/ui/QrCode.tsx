"use client";
import { create } from "qrcode";
import { useMemo } from "react";

const QUIET_ZONE = 4;

/**
 * A QR code drawn locally as one SVG path: the text (here an `otpauth://` URI that holds a secret) is never
 * sent to a third-party image service. Dark on white regardless of the theme, so scanners can read it.
 */
export function QrCode({
  value,
  label,
  size = 192,
}: {
  value: string;
  label: string;
  size?: number;
}) {
  const { path, modules } = useMemo(() => {
    const matrix = create(value, { errorCorrectionLevel: "M" }).modules;
    const n = matrix.size;
    let d = "";
    for (let row = 0; row < n; row++) {
      let col = 0;
      while (col < n) {
        if (!matrix.get(row, col)) {
          col++;
          continue;
        }
        const start = col;
        while (col < n && matrix.get(row, col)) col++;
        d += `M${start + QUIET_ZONE} ${row + QUIET_ZONE}h${col - start}v1h-${col - start}z`;
      }
    }
    return { path: d, modules: n + QUIET_ZONE * 2 };
  }, [value]);

  return (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox={`0 0 ${modules} ${modules}`}
      shapeRendering="crispEdges"
      className="rounded-md border border-line"
    >
      <rect width={modules} height={modules} fill="var(--color-paper)" />
      <path d={path} fill="var(--color-ink)" />
    </svg>
  );
}
