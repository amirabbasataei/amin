import { normalizeIranMobile, toAsciiDigits } from "../identity/phone";
import { isValidNationalId, normalizeNationalId } from "../kyc/national-id";
import { normalizeTxRef } from "../ledger/tx-ref";

export const SEARCH_KINDS = ["phone", "nationalId", "userId", "transactionRef"] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];

export interface UserQuery {
  phone: string | null;
  nationalId: string | null;
  userId: string | null;
  transactionRef: string | null;
  /** Every way the text could be read; empty when it is none of them. */
  kinds: SearchKind[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Reads what a member of staff typed into the search box. There is no search by name: a customer is found by
 * something only they or their records hold. Ten digits starting with 9 can be both a mobile number without
 * its leading zero and a national ID, so both are tried.
 */
export function parseUserQuery(input: string): UserQuery {
  const text = toAsciiDigits(input).trim();
  const userId = UUID.test(text) ? text.toLowerCase() : null;
  const transactionRef = userId ? null : normalizeTxRef(text);
  const phone = userId || transactionRef ? null : normalizeIranMobile(text);
  const digits = userId || transactionRef ? null : normalizeNationalId(text);
  const nationalId = digits && isValidNationalId(digits) ? digits : null;
  const found = { phone, nationalId, userId, transactionRef };
  return { ...found, kinds: SEARCH_KINDS.filter((k) => found[k] !== null) };
}
