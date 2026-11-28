/**
 * Money is always an integer count of the asset's minor unit, held as `bigint`.
 * It crosses the API and the database as a decimal string, never as a JS number.
 */
const INTEGER = /^-?(0|[1-9]\d*)$/;

export function parseMinor(value: string): bigint {
  if (!INTEGER.test(value)) {
    throw new Error(`Invalid minor-unit amount: ${JSON.stringify(value)}`);
  }
  return BigInt(value);
}

export function formatMinor(value: bigint): string {
  return value.toString(10);
}
