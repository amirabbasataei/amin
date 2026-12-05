import { minorToDecimalString } from "@/lib/format";

/**
 * Bridges between the amount field (an integer string of minor units, like everything that goes to the API)
 * and the temporary sample store, which counts in plain numbers. Only the sample screens import this, and it
 * goes away with them.
 *
 * @deprecated temp
 */
export const demoNumber = (minor: string, decimals = 0): number =>
  Number(minorToDecimalString(minor, decimals) || 0);

/** A sample balance as a field value, rounded down so "all of it" never exceeds it; "" for nothing. */
export const demoMinor = (value: number, decimals = 0): string => {
  const scaled = Math.floor(value * 10 ** decimals + 1e-6);
  return scaled > 0 ? String(scaled) : "";
};
