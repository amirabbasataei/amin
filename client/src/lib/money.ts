/**
 * Money from the API is an integer string of minor units. These helpers exist for display only (adding up
 * rows that are shown together, drawing a progress bar). Nothing here prices, charges or allows anything.
 */
export function sumMinor(amounts: readonly string[]): string {
  return amounts.reduce((total, a) => total + BigInt(a), 0n).toString(10);
}

export const isPositive = (minor: string): boolean => BigInt(minor) > 0n;

/** How far `value` is towards `goal`, as a percentage (two decimals) for a progress bar; 0 for no goal. */
export function percentOf(value: string, goal: string): number {
  const g = BigInt(goal);
  if (g <= 0n) return 0;
  return Number((BigInt(value) * 10_000n) / g) / 100;
}
