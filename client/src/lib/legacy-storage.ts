/**
 * Earlier builds kept the whole demo wallet (name, balances, bank accounts) in the browser. Nothing is stored
 * there any more; this removes what such a build left behind. It is the only code that touches web storage
 * (ESLint bans it elsewhere), and it only ever deletes.
 */
export const LEGACY_STORAGE_KEY = "kif-demo-state";

export function dropLegacyStorage(): void {
  try {
    // eslint-disable-next-line no-restricted-globals -- removal only, see above
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    /* storage is not available (private mode): there is nothing to remove */
  }
}
