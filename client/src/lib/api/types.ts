import type { PublicPaths } from "@amin/contracts";

/** Response shapes of the public API, taken from the generated contract (`npm run contracts`). */
type Ok<P extends keyof PublicPaths, M extends keyof PublicPaths[P]> = PublicPaths[P][M] extends {
  responses: { 200: { content: { "application/json": infer T } } };
}
  ? T
  : never;

export type Me = Ok<"/me", "get">;
export type Limits = Ok<"/me/limits", "get">;
export type Asset = Ok<"/assets", "get">["assets"][number];
export type Wallet = Ok<"/wallet", "get">;
export type Holding = Wallet["holdings"][number];
export type AllowedAction = Holding["allowedActions"][number];
export type Pocket = Ok<"/pockets", "get">["pockets"][number];
export type Topup = Ok<"/topups/{id}", "get">;
export type TransactionPage = Ok<"/transactions", "get">;
export type Transaction = TransactionPage["items"][number];
export type KycStatus = Ok<"/kyc", "get">;
export type KycCase = KycStatus["cases"][number];
export type BankAccount = Ok<"/bank-accounts", "get">["bankAccounts"][number];
export type Passkey = Ok<"/me/passkeys", "get">["passkeys"][number];
