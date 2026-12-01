/**
 * Rial value of a holding. Only rial itself can be valued until the price feed lands (Phase 16/20); every
 * other asset answers `null`, and the totals say they are incomplete instead of guessing a price. Prices
 * never come from a client, so there is no fallback to a demo rate.
 */
export function rialValueOf(asset: { kind: string }, amountMinor: bigint): bigint | null {
  return asset.kind === "rial" ? amountMinor : null;
}
