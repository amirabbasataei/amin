import { Injectable } from "@nestjs/common";
import type { Queryable } from "../../platform/db/db";

export interface TopupCredited {
  operationId: string;
  userId: string;
  ownerId: string;
  pocketId: string;
  /** Rial minor units. */
  amountMinor: bigint;
}

/**
 * What else happens to money that has just arrived: the split and round-up rules of Phase 25. It runs inside
 * the transaction that credits the top-up, so a rule's postings commit with the credit or not at all. Anything
 * with an outside effect goes through the outbox.
 */
export abstract class TopupHooks {
  abstract afterCredit(tx: Queryable, credited: TopupCredited): Promise<void>;
}

/** Until Phase 25 there are no rules to apply. */
@Injectable()
export class NoTopupHooks extends TopupHooks {
  afterCredit(): Promise<void> {
    return Promise.resolve();
  }
}
