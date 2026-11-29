import type { Result } from "@/lib/store";
import type { Tx } from "@/lib/types";

/** A finished transaction for tests; override only what the test is about. */
export const makeTx = (over: Partial<Tx> = {}): Tx => ({
  id: "tx-1",
  ref: "KF-1234567",
  type: "topup",
  title: "شارژ با درگاه",
  sign: 1,
  amount: 1_000_000,
  assetId: "rial",
  fee: 0,
  status: "done",
  at: "2026-11-29T10:00:00.000Z",
  product: "kif",
  pocketName: "کیف اصلی",
  ...over,
});

export const accepted = (over: Partial<Tx> = {}): Result => ({ ok: true, tx: makeTx(over) });
