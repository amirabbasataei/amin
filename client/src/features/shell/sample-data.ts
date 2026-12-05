/**
 * Screens that still run on the temporary in-memory store (`lib/store.tsx`): their balances and results are
 * sample data. Each phase that connects one of them to the API removes its entry here.
 */
const SAMPLE_DATA_PATHS: RegExp[] = [
  /^\/(topup|withdraw|move|convert|gold|pay|scan|gift|give|auto|org|migration)(\/|$)/,
  /^\/assets\/[^/]+\/trade(\/|$)/,
  /^\/pockets\/[^/]+\/move(\/|$)/,
];

export const isSampleDataPath = (path: string): boolean =>
  SAMPLE_DATA_PATHS.some((p) => p.test(path));
